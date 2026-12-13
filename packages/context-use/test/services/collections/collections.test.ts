import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { CollectionsPatch } from '#backend/models/collections/membership.ts';
import { CollectionProperties } from '#backend/models/collections/model.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { RecordsRepository } from '#backend/repositories/records/repository.ts';
import { CollectionsService } from '#backend/services/collections/service.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';
import { RecordsService } from '#backend/services/records/service.ts';

const MEMBER_COUNT = 4;
const ownerId = 'a';
const change = { clientName: null, message: 'Organize projects' };
const actor = { kind: 'owner' } as const;
const properties = CollectionProperties.parse([
  { key: 'due-date', title: 'Deadline', type: 'date' },
  { key: 'stage', title: 'Stage', type: 'category', options: ['Open', 'Done'] },
  { key: 'note', title: 'Note', type: 'text' },
]);
const key = { ownerId, readableId: 'projects' };
const query = { ...key, limit: 1, offset: 0 };

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), 'collections-'));
  const db = await createSqliteDatabase({ dataFolder: dir });
  const pages = new KnowledgePagesService({
    pages: new KnowledgePagesRepository(db),
    storage: new LocalStorage(join(dir, 'storage')),
  });
  const collections = new CollectionsService(new CollectionsRepository(db));
  const dispose = async () => {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  };
  try {
    await runMigrations({
      db,
      migrations: new Map([...getMigrations()].filter(([file]) => file < '0018')),
    });
    for (const owner of [ownerId, 'b']) {
      await db`insert into auth_user (id,name,email,emailVerified,createdAt,updatedAt)
 values (${owner},'Owner',${`${owner}@example.com`},1,'2026-01-01','2026-01-01')`;
    }
    await db`insert into resource_change(owner_id,resource_type,readable_id,name,action,message,details,created_at)
 values ('a','page','old','Old','created','Existing','[]','2026-01-01')`;
    await runMigrations({ db });
    await collections.create({ ownerId, change, title: 'Projects', properties });
    const records = new RecordsService({
      records: new RecordsRepository(db),
      storage: new LocalStorage(join(dir, 'storage')),
    });
    return { db, pages, collections, records, [Symbol.asyncDispose]: dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

test('upgrade retains history and collection keys are stable and scoped to an owner', async () => {
  await using fixture = await setup();
  const { collections, db } = fixture;
  expect([...(await db`select sequence,message from resource_change order by sequence`)]).toEqual([
    { sequence: 1, message: 'Existing' },
    { sequence: 2, message: change.message },
  ]);
  expect(await collections.create({ ownerId, change, title: 'Projects!' })).toEqual({
    state: 'title_conflict',
  });
  expect(await collections.find({ ...key, ownerId: 'b' })).toBeNull();
  expect((await collections.create({ ownerId: 'b', change, title: 'Projects' })).state).toBe(
    'saved',
  );
  await collections.update({
    ...key,
    change,
    title: 'Work',
    properties: [...properties].reverse(),
  });
  expect(await collections.find(key)).toEqual({
    readableId: 'projects',
    title: 'Work',
    properties: [...properties].reverse(),
  });
});

test('query validates filters, scopes membership and sorts missing values last before paginating', async () => {
  await using fixture = await setup();
  const { collections, db, pages } = fixture;
  for (const [title, stage, date] of [
    ['A', 'Open', '2026-12-31'],
    ['B', 'Open', '2026-02-16'],
    ['C', 'Done'],
    ['D'],
    ['E', 'Open', '2026-12-11'],
  ] as const) {
    const owner = title === 'E' ? 'b' : ownerId;
    await pages.create({
      ownerId: owner,
      actor,
      markdown: `# ${title}\n\nBody`,
      message: 'Create',
    });
    await db`update knowledge_page set collections=${JSON.stringify({ projects: { stage, 'due-date': date } })} where readable_id=${title.toLowerCase()}`;
  }
  expect((await collections.list(query)).items[0]?.memberCount).toBe(MEMBER_COUNT);
  const sort = { property: 'due-date', direction: 'desc' } as const;
  expect(
    await collections.query({
      ...query,
      sort,
      filters: [
        { property: 'stage', operator: 'in', value: ['Open'] },
        { property: 'due-date', operator: 'before', value: '2026-10-01' },
      ],
    }),
  ).toMatchObject({ page: { items: [{ title: 'B' }], total: 1, nextOffset: null } });
  expect(await collections.query({ ...query, sort, offset: 1 })).toMatchObject({
    page: { items: [{ title: 'B' }], total: 4, nextOffset: 2 },
  });
  expect(await collections.query({ ...query, sort, offset: 4 })).toMatchObject({
    page: { items: [], total: 4, nextOffset: null },
  });
  expect(
    await collections.query({ ...query, filters: [{ property: 'stage', operator: 'isEmpty' }] }),
  ).toMatchObject({ page: { items: [{ title: 'D' }], total: 1 } });
  expect(
    (
      await collections.query({
        ...query,
        filters: [{ property: 'stage', operator: 'before', value: 'Open' }],
      })
    ).state,
  ).toBe('invalid_query');
  await pages.archive({ ownerId, change, readableId: 'c' });
  expect(await collections.query(query)).toMatchObject({ page: { total: 3 } });
  const narrowed = properties.map((p) => (p.type === 'category' ? { ...p, options: ['Open'] } : p));
  expect(await collections.update({ ...key, change, properties: narrowed })).toEqual({
    state: 'property_in_use',
    property: 'stage',
    affected: 1,
  });
  expect((await collections.find(key))?.properties).toEqual(properties);
});

test('page patches preserve unrelated fields, published revision and empty memberships', async () => {
  await using fixture = await setup();
  const { pages, collections, db } = fixture;
  const identity = { ownerId, readableId: 'plan' };
  const update = { ...identity, actor, message: 'Organize' };
  await collections.create({ ownerId, title: 'Other', change });
  await pages.create({ ...update, markdown: '# Plan\n\nContent' });
  await db`update knowledge_page set public_id=${crypto.randomUUID()}, published_at='2026-12-01',published_revision_id=current_revision_id`;
  await pages.update({
    ...update,
    collections: { projects: { stage: 'Open', note: 'Keep' }, other: {} },
  });
  const saved = await pages.update({
    ...update,
    collections: { projects: { stage: null, 'due-date': '2028-02-29' } },
  });
  expect(saved).toMatchObject({
    state: 'saved',
    page: {
      revisionNumber: 1,
      publishedRevisionNumber: 1,
      collections: { projects: { note: 'Keep', 'due-date': '2028-02-29' }, other: {} },
    },
  });
  const extra = { key: 'owner', type: 'text', title: 'Owner' } as const;
  await collections.update({ ...key, change, properties: [extra, ...properties] });
  const preview = await pages.preview(identity);
  expect(preview?.collectionDefinitions[1]?.properties).toEqual([extra, ...properties]);
  expect(preview?.collections?.projects).not.toHaveProperty('owner');
  expect(preview?.collections?.projects).not.toHaveProperty('stage');
  expect(preview?.collectionDefinitions.map((c) => c.title)).toEqual(['Other', 'Projects']);
  expect(
    (
      await db`select page_revision_number from resource_change where resource_type='page' and action='updated'`
    ).map((r: { page_revision_number: number | null }) => r.page_revision_number),
  ).toEqual([null, null]);
  const revised = await pages.update({
    ...update,
    markdown: '# Updated\n\nBody',
    expectedRevisionNumber: 1,
    collections: { other: null },
  });
  expect(revised).toMatchObject({
    state: 'saved',
    page: { revisionNumber: 2, collections: { projects: { note: 'Keep' } } },
  });
  expect(await pages.update({ ...update, collections: { projects: null } })).toMatchObject({
    page: { collections: null },
  });
});

test('an invalid member or stale revision rejects a combined edit without touching the page', async () => {
  await using fixture = await setup();
  const { pages, collections } = fixture;
  await collections.create({ ownerId: 'b', change, title: 'Secret' });
  const identity = { ownerId, readableId: 'plan' };
  const update = {
    ...identity,
    actor,
    message: 'Change',
    expectedRevisionNumber: 1,
    markdown: '# Plan\n\nRevised',
  };
  await pages.create({ ...update, markdown: '# Plan\n\nOriginal' });
  const before = await pages.detail(identity);
  for (const patch of [
    { secret: {} },
    { projects: { 'due-date': '2026-02-29' } },
    { projects: { stage: 'Missing' } },
    { projects: { missing: null } },
  ]) {
    expect(
      (await pages.update({ ...update, collections: CollectionsPatch.parse(patch) })).state,
    ).toBe('invalid_collection_property');
  }
  expect(
    (await pages.update({ ...update, expectedRevisionNumber: 2, collections: { projects: {} } }))
      .state,
  ).toBe('revision_conflict');
  expect(await pages.detail(identity)).toEqual(before);
});

test('a single sorted result spans resource types and syncs preserve metadata through deletion and restoration', async () => {
  await using fixture = await setup();
  const { db, pages, records, collections } = fixture;
  const source = { provider: 'notes', kind: 'note', id: '42' };
  const record = { source, title: 'Note', body: 'Original' };
  const sync = { syncId: 'notes', revision: 1 };
  const { readableId } = await records.upsert({ ownerId, record, change, sync });
  await pages.create({ ownerId, actor, markdown: '# Plan\n\nContent', message: 'Create' });
  await db`insert into asset(id,owner_id,readable_id,name,media_type,size_bytes,content_hash,storage_key,created_at,updated_at)
   values ('asset-id',${ownerId},'plan','Plan','text/plain',1,${new Bun.CryptoHasher('sha256').update('a').digest('hex')},'asset-key','2026-01-01','2026-01-01')`;
  const plan = { ownerId, readableId: 'plan' };
  await pages.update({
    ...plan,
    actor,
    message: 'Track',
    collections: { projects: { 'due-date': '2027-02-02' } },
  });
  await collections.updateMember({
    ...plan,
    resourceType: 'asset',
    change,
    collections: { projects: { 'due-date': '2027-02-03' } },
  });
  const input = { ownerId, readableId, resourceType: 'record', change } as const;
  expect(
    (await collections.updateMember({ ...input, collections: { projects: { stage: 'Invalid' } } }))
      .state,
  ).toBe('invalid_collection_property');
  const patch = { projects: { stage: 'Done', 'due-date': '2027-02-01' } };
  await collections.updateMember({ ...input, collections: patch });
  await records.upsert({
    ownerId,
    record: { ...record, body: 'Revised' },
    change,
    sync: { ...sync, revision: 2 },
  });
  expect(await records.findResource({ ownerId, readableId })).toMatchObject({
    body: 'Revised',
    collections: patch,
    collectionDefinitions: [{ readableId: 'projects' }],
  });
  const sorted = { ...query, sort: { property: 'due-date', direction: 'asc' as const } };
  for (const [offset, resourceType] of ['record', 'page', 'asset'].entries()) {
    expect(await collections.query({ ...sorted, offset })).toMatchObject({
      page: { items: [{ resourceType }], total: 3 },
    });
  }
  expect(await collections.query({ ...query, resourceTypes: ['record'] })).toMatchObject({
    page: { items: [{ properties: patch.projects }], total: 1 },
  });
  await new RecordsRepository(db).write({
    ownerId,
    readableId,
    receivedAt: '2027-01-01T00:00:00.000Z',
    change,
    deletion: { source, sourceUpdatedAt: '2027-01-01T00:00:00.000Z' },
    sync: { ...sync, revision: 3 },
  });
  expect(await collections.query(query)).toMatchObject({ page: { total: 2 } });
  expect(
    (await collections.updateMember({ ...input, collections: { projects: null } })).state,
  ).toBe('not_found');
  expect(
    (
      await collections.update({
        ...key,
        change,
        properties: properties.filter((p) => p.key !== 'stage'),
      })
    ).state,
  ).toBe('property_in_use');
  await records.upsert({ ownerId, record, change, sync: { ...sync, revision: 4 } });
  expect(await collections.query(sorted)).toMatchObject({
    page: { items: [{ properties: patch.projects }], total: 3 },
  });
});
