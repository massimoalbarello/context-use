import { expect, test } from 'bun:test';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { withAuthTestDatabase } from '../../lib/auth/auth-test-database.ts';
import { seedOwner } from './seed-owner.ts';

test('the entity upgrade preserves mixed memberships and starts existing entities unassigned', async () => {
  const name = '0021_entity_collections.sql';
  const migrations = getMigrations();
  await withAuthTestDatabase({
    migrations: new Map([...migrations].filter(([file]) => file < name)),
    run: async (db) => {
      await seedOwner({ database: db, ownerId: 'owner' });
      await db`insert into collections(id, owner_id, readable_id, title, created_at, updated_at)
        values ('work', 'owner', 'work', 'Work', '2026-01-01', '2026-01-01')`;
      await db`update knowledge_page set collections = '{"work":{}}'`;
      await db`update asset set collections = '{"work":{}}'`;
      await db`update record set collections = '{"work":{}}'`;
      const members = () => db`select * from collection_resource where collections is not null
        order by resource_type, readable_id`;
      const before = await members();
      await runMigrations({ db, migrations: new Map([[name, migrations.get(name)!]]) });
      expect(await members()).toEqual(before);
      const entities =
        await db`select title, collections from collection_resource where resource_type='entity'`;
      expect([...entities]).toEqual([{ title: 'Entity', collections: null }]);
      const invalidUpdate = async () => db`update entity set collections = '[]'`;
      await expect(invalidUpdate()).rejects.toThrow('CHECK constraint failed');
    },
  });
});
