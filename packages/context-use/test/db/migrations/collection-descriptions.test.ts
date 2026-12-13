import { expect, test } from 'bun:test';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { MAX_DESCRIPTION } from '#backend/models/collections/model.ts';
import { withAuthTestDatabase } from '../../lib/auth/auth-test-database.ts';
import { seedOwner } from './seed-owner.ts';

test('existing collections keep their definitions and can acquire a brief description', async () => {
  const name = '0022_collection_descriptions.sql';
  const migrations = getMigrations();
  await withAuthTestDatabase({
    migrations: new Map([...migrations].filter(([file]) => file < name)),
    run: async (db) => {
      await seedOwner({ database: db, ownerId: 'owner' });
      const properties = JSON.stringify([{ key: 'note', type: 'text', title: 'Note' }]);
      await db`insert into collections(id, owner_id, readable_id, title, properties, created_at, updated_at)
        values ('work', 'owner', 'work', 'Work', ${properties}, '2026-01-01', '2026-01-01')`;
      await runMigrations({ db, migrations: new Map([[name, migrations.get(name)!]]) });
      const [row] =
        await db`select title, description, properties from collections where readable_id = 'work'`;
      expect(row).toEqual({ title: 'Work', description: null, properties });
      const setDescription = async (value: string) =>
        db`update collections set description = ${value}`;
      await setDescription('x'.repeat(MAX_DESCRIPTION));
      for (const invalid of ['   ', 'x'.repeat(MAX_DESCRIPTION + 1)]) {
        await expect(setDescription(invalid)).rejects.toThrow('CHECK constraint failed');
      }
    },
  });
});
