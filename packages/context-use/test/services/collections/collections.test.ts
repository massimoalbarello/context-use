import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { CollectionsPatch } from '#backend/models/collections/membership.ts';
import { CollectionProperties } from '#backend/models/collections/model.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { EntitiesRepository } from '#backend/repositories/entities/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { RecordsRepository } from '#backend/repositories/records/repository.ts';
import { CollectionsService } from '#backend/services/collections/service.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';
import { RecordsService } from '#backend/services/records/service.ts';

const MEMBER_COUNT = 4;
const ownerId = 'a';
const change = { clientName: null, message: 'Organize projects' };
const description = 'Active work and upcoming deadlines.';
const actor = { kind: 'owner' } as const;
const properties = CollectionProperties.parse([
  { key: 'due-date', title: 'Deadline', type: 'date' },
  { key: 'stage', title: 'Stage', type: 'category', options: ['Open', 'Done'] },
  { key: 'note', title: 'Note', type: 'text' },
]);
const key = { ownerId, readableId: 'projects' };
const query = { ...key, limit: 1, offset: 0 };
const interval = { key: 'work-period', title: 'Work period', type: 'pageInterval' } as const;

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
    await runMigrations({ db });
    for (const owner of [ownerId, 'b']) {
      await db`insert into auth_user (id,name,email,emailVerified,createdAt,updatedAt)
 values (${owner},'Owner',${`${owner}@example.com`},1,'2026-01-01','2026-01-01')`;
    }
    await collections.create({ ownerId, change, title: 'Projects', description, properties });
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

test('collection keys are stable and scoped to an owner', async () => {
  await using fixture = await setup();
  const { collections } = fixture;
  expect(await collections.create({ ownerId, change, title: 'Projects!', description })).toEqual({
    state: 'title_conflict',
  });
  expect(await collections.find({ ...key, ownerId: 'b' })).toBeNull();
  const other = await collections.create({
    ownerId: 'b',
    change,
    title: 'Projects',
    description: 'Private commissions',
  });
  expect(other.state).toBe('saved');
  expect((await collections.list(query)).items).toMatchObject([{ description }]);
  await collections.update({
    ...key,
    change,
    title: 'Work',
    properties: [...properties].reverse(),
  });
  expect(await collections.find(key)).toEqual({
    readableId: 'projects',
    title: 'Work',
    description,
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
  expect(
    await collections.query({
      ...query,
      sort: { property: null, direction: 'desc' },
      filters: [
        { property: 'stage', operator: 'contains', value: 'oP' },
        { property: 'due-date', operator: 'contains', value: '2026-02' },
        { property: 'due-date', operator: 'onOrBefore', value: '2026-02-28' },
      ],
    }),
  ).toMatchObject({ page: { items: [{ title: 'B' }], total: 1 } });
  expect(
    await collections.query({ ...query, sort: { property: null, direction: 'desc' }, offset: 1 }),
  ).toMatchObject({ page: { items: [{ title: 'C' }], total: 4, nextOffset: 2 } });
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
  for (const filter of [
    { property: 'stage', operator: 'before', value: 'Open' },
    { property: 'stage', operator: 'equals', value: 'Op' },
    { property: 'due-date', operator: 'onOrBefore', value: '2026-02' },
  ] as const) {
    expect(await collections.query({ ...query, filters: [filter] })).toMatchObject({
      state: 'invalid_query',
    });
  }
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

test('the interval follows page revisions only in collections that opt in and cannot be patched', async () => {
  await using fixture = await setup();
  const { pages, collections } = fixture;
  const page = { ownerId, actor, markdown: '# Plan\n\nScope', message: 'Plan' };
  const update = { ownerId, actor, readableId: 'plan', message: 'Update plan' };
  await pages.create({ ...page, temporalCoverage: '2025~/..' });
  await collections.create({ ownerId, title: 'Other', description: 'Miscellaneous notes', change });
  const memberships = { projects: { note: 'Keep' }, other: {} };
  await pages.update({ ...update, collections: memberships });
  await collections.update({ ...key, change, properties: [interval, ...properties] });
  const values = async (readableId = key.readableId) => {
    const result = await collections.query({ ...query, readableId });
    return result.state === 'ok' && result.page.items[0]?.properties;
  };
  expect(await values()).toEqual({ note: 'Keep', 'work-period': '2025~/..' });
  expect(await values('other')).toEqual({});
  for (const value of ['2026', null]) {
    expect(
      await pages.update({
        ...update,
        collections: { projects: { 'work-period': value, note: 'Reject' } },
      }),
    ).toMatchObject({ state: 'invalid_collection_property', property: 'work-period' });
  }
  const renamed = { ...interval, title: 'Tenure' };
  await collections.update({ ...key, change, properties: [...properties, renamed] });
  const revised = await pages.update({
    ...page,
    ...update,
    expectedRevisionNumber: 1,
    temporalCoverage: '2025~/2026-04?',
  });
  expect(revised).toMatchObject({ state: 'saved', page: { collections: memberships } });
  expect(await values()).toEqual({ note: 'Keep', 'work-period': '2025~/2026-04?' });
  expect((await collections.update({ ...key, change, properties })).state).toBe('saved');
  expect(await values()).toEqual(memberships.projects);
  expect((await pages.detail(update))?.temporalCoverage).toBe('2025~/2026-04?');
});

test('intervals sort by start before pagination and overlap inclusive dates at the precision of the page', async () => {
  await using fixture = await setup();
  const { pages, collections } = fixture;
  await collections.update({ ...key, change, properties: [interval] });
  for (const [title, temporalCoverage] of [
    ['Undated', null],
    ['Later', '2025-03/..'],
    ['Earlier', '2025?/2025-02~'],
  ] as const) {
    const input = { ownerId, actor, message: 'Track' };
    await pages.create({ ...input, markdown: `# ${title}\n\nScope`, temporalCoverage });
    await pages.update({
      ...input,
      readableId: title.toLowerCase(),
      collections: { projects: {} },
    });
  }
  const property = interval.key;
  const sort = { property, direction: 'desc' } as const;
  expect(await collections.query({ ...query, sort })).toMatchObject({
    page: { items: [{ title: 'Later' }], total: 3, nextOffset: 1 },
  });
  expect(await collections.query({ ...query, sort, offset: 2 })).toMatchObject({
    page: { items: [{ title: 'Undated', properties: {} }] },
  });
  const overlap = (value: string) =>
    collections.query({ ...query, filters: [{ property, operator: 'overlaps', value }] });
  expect(await overlap('2025-02-28')).toMatchObject({
    page: { total: 1, items: [{ title: 'Earlier' }] },
  });
  expect(await overlap('2025-03-01/..')).toMatchObject({
    page: { total: 1, items: [{ title: 'Later' }] },
  });
  expect(await overlap('2025')).toMatchObject({ page: { total: 2 } });
  expect(await overlap('2025-02-29')).toMatchObject({ state: 'invalid_query' });
});

test('page patches preserve unrelated fields, published revision and empty memberships', async () => {
  await using fixture = await setup();
  const { pages, collections, db } = fixture;
  const identity = { ownerId, readableId: 'plan' };
  const update = { ...identity, actor, message: 'Organize' };
  await collections.create({ ownerId, title: 'Other', description: 'Miscellaneous notes', change });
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
  await collections.create({ ownerId: 'b', change, title: 'Secret', description: 'Private notes' });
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

test('entity memberships are private, survive renames and archiving, and protect stored values', async () => {
  await using fixture = await setup();
  const { db, collections } = fixture;
  const entities = new EntitiesRepository(db);
  const identity = { ownerId, readableId: 'ada' };
  const input = { ...identity, change, resourceType: 'entity' } as const;
  const now = '2026-01-01T00:00:00.000Z';
  await entities.create({
    ...identity,
    id: Bun.randomUUIDv7(),
    name: 'Ada',
    description: 'Engineer',
    entityType: 'person',
    createdAt: now,
    change,
  });
  await collections.create({ ownerId, change, title: 'Friends', description: 'Close friends' });
  const patch = { friends: {}, projects: { stage: 'Done' } };
  expect(await collections.updateMember({ ...input, ownerId: 'b', collections: patch })).toEqual({
    state: 'not_found',
  });
  await collections.updateMember({ ...input, collections: patch });
  await collections.updateMember({ ...input, collections: patch });
  expect(
    await collections.updateMember({
      ...input,
      collections: { friends: null, projects: { stage: 'Invalid' } },
    }),
  ).toMatchObject({ state: 'invalid_collection_property' });
  const changes =
    await db`select name from resource_change where resource_type='entity' and action='updated'`;
  expect([...changes]).toEqual([{ name: 'Ada' }]);
  await entities.update({
    ...identity,
    change,
    name: 'Ada Lovelace',
    description: 'Engineer',
    updatedAt: now,
  });
  const friends = { ...query, readableId: 'friends', search: 'lovelace' };
  const member = {
    resourceType: 'entity',
    readableId: 'ada',
    title: 'Ada Lovelace',
    properties: {},
  };
  expect(await collections.query(friends)).toMatchObject({ page: { items: [member], total: 1 } });

  await entities.archive({ ...identity, change, archivedAt: now });
  expect(await collections.query(friends)).toMatchObject({ page: { total: 0 } });
  expect((await collections.list(query)).items[0]?.memberCount).toBe(0);
  expect(await collections.updateMember({ ...input, collections: { friends: null } })).toEqual({
    state: 'not_found',
  });
  expect(await collections.update({ ...key, change, properties: [] })).toEqual({
    state: 'property_in_use',
    property: 'stage',
    affected: 1,
  });
  await entities.unarchive({ ...identity, change, unarchivedAt: now });
  expect(await collections.query(friends)).toMatchObject({ page: { items: [member], total: 1 } });
  expect(await collections.updateMember({ ...input, collections: { friends: null } })).toEqual({
    state: 'saved',
    collections: { projects: patch.projects },
  });
  expect(await collections.query(friends)).toMatchObject({ page: { total: 0 } });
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
  await db`insert into entity(id, owner_id, readable_id, name, description, entity_type, created_at, updated_at)
    values ('entity-id',${ownerId},'plan','Plan','Customer','organization','2026-01-01','2026-01-01')`;
  await collections.updateMember({
    ...plan,
    resourceType: 'entity',
    change,
    collections: { projects: { 'due-date': '2027-01-31' } },
  });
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
  for (const [offset, resourceType] of ['entity', 'record', 'page', 'asset'].entries()) {
    expect(await collections.query({ ...sorted, offset })).toMatchObject({
      page: { items: [{ resourceType }], total: 4 },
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
  expect(await collections.query(query)).toMatchObject({ page: { total: 3 } });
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
  expect(await collections.query({ ...sorted, offset: 1 })).toMatchObject({
    page: { items: [{ properties: patch.projects }], total: 4 },
  });
});
