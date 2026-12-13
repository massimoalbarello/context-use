import { expect, test } from 'bun:test';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { withAuthTestDatabase } from '../../lib/auth/auth-test-database.ts';
import { seedOwner } from './seed-owner.ts';

test('the search mapping preserves FTS row IDs across rollback and retry and accepts new resource types', async () => {
  const name = '0023_collection_search.sql';
  const migrations = getMigrations();
  const migration = migrations.get(name)!;
  await withAuthTestDatabase({
    migrations: new Map([...migrations].filter(([file]) => file < name)),
    run: async (db) => {
      await seedOwner({ database: db, ownerId: 'owner' });
      await db`insert into hypermedia_search_document (id, owner_id, resource_type, readable_id)
        values (42, 'owner', 'entity', 'entity')`;
      await db`insert into hypermedia_search_fts (rowid, label) values (42, 'Needle')`;
      const matches = (table: string) => db`select r.id, r.owner_id, r.resource_type, r.readable_id
        from ${db(table)} r join hypermedia_search_fts on hypermedia_search_fts.rowid = r.id
        where hypermedia_search_fts match 'needle'`;
      const original = await matches('hypermedia_search_document');
      expect(original).toHaveLength(1);
      const apply = (file: Blob) => runMigrations({ db, migrations: new Map([[name, file]]) });
      const failed = new Blob([
        migration,
        '\n-- statement-breakpoint\nselect * from missing_table;',
      ]);
      await expect(apply(failed)).rejects.toThrow('missing_table');
      expect(await matches('hypermedia_search_document')).toEqual(original);
      await apply(migration);
      expect(await matches('hypermedia_search_resource')).toEqual(original);
      await db`insert into hypermedia_search_resource (owner_id, resource_type, readable_id)
        values ('owner', 'future_type', 'entity')`;
      await db`delete from auth_user where id = 'owner'`;
      expect(await db`select id from hypermedia_search_resource`).toHaveLength(0);
      expect(await db`select rowid from hypermedia_search_fts`).toHaveLength(0);
    },
  });
});
