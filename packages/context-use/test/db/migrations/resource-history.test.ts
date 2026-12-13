import { expect, test } from 'bun:test';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { withAuthTestDatabase } from '../../lib/auth/auth-test-database.ts';
import { seedOwner } from './seed-owner.ts';

const HISTORY_MIGRATION_NAME = '0016_reset_resource_history_for_unarchiving.sql';

test('resetting history discards all old events, preserves resources, and runs only once', async () => {
  await withAuthTestDatabase({
    migrations: new Map([...getMigrations()].filter(([name]) => name < HISTORY_MIGRATION_NAME)),
    run: async (database) => {
      const now = new Date().toISOString();
      for (const ownerId of [OWNER_USER_ID, 'other-owner']) {
        await database`
          insert into "auth_user"
            ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
          values (${ownerId}, ${'Owner'}, ${`${ownerId}@example.invalid`}, ${true}, ${now}, ${now})
        `;
        await database`
          insert into entity (id, owner_id, readable_id, name, description, created_at, updated_at)
          values (${Bun.randomUUIDv7()}, ${ownerId}, 'colleague', 'Colleague', 'Preserved resource', ${now}, ${now})
        `;
        await database`
          insert into resource_change
            (owner_id, resource_type, readable_id, name, action, message, details, created_at)
          values (${ownerId}, 'entity', 'colleague', 'Colleague', 'created', 'Added a colleague', '[]', ${now})
        `;
      }
      const ownersBefore = await database`select * from "auth_user" order by "id"`;
      const entitiesBefore = await database`select * from "entity" order by "owner_id"`;
      const historyBefore = await database`select * from "resource_change" order by "sequence"`;
      expect(historyBefore).toHaveLength(ownersBefore.length);

      const migration = getMigrations().get(HISTORY_MIGRATION_NAME);
      if (!migration) {
        throw new Error('Missing history reset migration');
      }
      await expect(
        runMigrations({
          db: database,
          migrations: new Map([
            [
              HISTORY_MIGRATION_NAME,
              new Blob([await migration.text(), '\ncreate table "resource_change" ("id" text);']),
            ],
          ]),
        }),
      ).rejects.toThrow('already exists');
      expect(await database`select * from "resource_change" order by "sequence"`).toEqual(
        historyBefore,
      );

      const migrations = new Map([[HISTORY_MIGRATION_NAME, migration]]);
      await runMigrations({ db: database, migrations });

      expect(await database`select * from "resource_change"`).toHaveLength(0);
      expect(await database`select * from "auth_user" order by "id"`).toEqual(ownersBefore);
      expect(await database`select * from "entity" order by "owner_id"`).toEqual(entitiesBefore);
      const insertAction = async ({
        action,
        ownerId = OWNER_USER_ID,
      }: {
        action: string;
        ownerId?: string;
      }) => database`
        insert into "resource_change"
          ("owner_id", "resource_type", "readable_id", "name", "action", "message", "details", "created_at")
        values (${ownerId}, ${'entity'}, ${'colleague'}, ${'Colleague'}, ${action},
          ${'Restored a colleague'}, ${'[]'}, ${now})
        returning "sequence"
      `;
      expect(await insertAction({ action: 'unarchived' })).toEqual([{ sequence: 1 }]);
      await expect(insertAction({ action: 'unknown' })).rejects.toThrow();
      await expect(
        insertAction({ action: 'unarchived', ownerId: 'missing-owner' }),
      ).rejects.toThrow();
      const newHistory = await database`select * from "resource_change"`;
      await runMigrations({ db: database, migrations });
      expect(await database`select * from "resource_change"`).toEqual(newHistory);
      expect(await database.unsafe('pragma foreign_key_check')).toHaveLength(0);
      expect(
        (await database.unsafe('pragma index_info("resource_change_owner_order")')).map(
          (column: { name: string }) => column.name,
        ),
      ).toEqual(['owner_id', 'created_at', 'sequence']);
    },
  });
});

test('the collections upgrade resets only history and preserves new events on restart', async () => {
  const name = '0019_collection_history.sql';
  const migrations = getMigrations();
  const migration = migrations.get(name);
  if (!migration) {
    throw new Error('Missing collection history migration');
  }
  await withAuthTestDatabase({
    migrations: new Map([...migrations].filter(([file]) => file < name)),
    run: async (db) => {
      for (const ownerId of ['first', 'second']) {
        await seedOwner({ database: db, ownerId });
        await db`insert into resource_change
          (owner_id, resource_type, readable_id, name, action, message, details, created_at)
          values (${ownerId}, 'page', ${`${ownerId}-source`}, 'Page', 'created', 'Added page', '[]', '2026-01-01')`;
      }
      await db`insert into collections (id, owner_id, readable_id, title, created_at, updated_at)
        values ('launch', 'first', 'launch', 'Launch', '2026-01-01', '2026-01-01')`;
      await db`update knowledge_page set collections = '{"launch":{}}' where id = 'first-source'`;
      const resources = async () => ({
        owners: await db`select * from auth_user order by id`,
        pages: await db`select * from knowledge_page order by id`,
        revisions: await db`select * from knowledge_page_revision order by id`,
        entities: await db`select * from entity order by id`,
        records: await db`select * from record order by owner_id`,
        assets: await db`select * from asset order by id`,
        collections: await db`select * from collections order by id`,
      });
      const before = await resources();
      const history = await db`select * from resource_change order by sequence`;
      expect(history).toHaveLength(2);

      const failing = new Blob([
        await migration.text(),
        '\ncreate table resource_change (id text);',
      ]);
      await expect(runMigrations({ db, migrations: new Map([[name, failing]]) })).rejects.toThrow(
        'already exists',
      );
      expect(await db`select * from resource_change order by sequence`).toEqual(history);

      const upgrade = new Map([[name, migration]]);
      await runMigrations({ db, migrations: upgrade });
      expect(await db`select * from resource_change`).toHaveLength(0);
      expect(await resources()).toEqual(before);
      expect(await db.unsafe('pragma foreign_key_check')).toHaveLength(0);

      await db`insert into resource_change
        (owner_id, resource_type, readable_id, name, action, message, details, created_at)
        values ('first', 'collection', 'launch', 'Launch', 'updated', 'Renamed', '[]', '2026-01-02')`;
      await runMigrations({ db });
      const events = await db`select message from resource_change`;
      expect(events).toHaveLength(1);
      expect(events[0].message).toBe('Renamed');
    },
  });
});
