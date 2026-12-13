import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { CollectionProperties } from '#backend/models/collections/model.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { CollectionsService } from '#backend/services/collections/service.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';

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
    return { db, pages, collections, [Symbol.asyncDispose]: dispose };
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
  expect((await collections.list(query)).items[0]?.pageCount).toBe(MEMBER_COUNT);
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
