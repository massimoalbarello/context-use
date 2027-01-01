import { expect, test } from 'bun:test';
import { runMigrations } from '#backend/db/migrate.ts';
import { getMigrations } from '#backend/lib/assets.ts';
import { withAuthTestDatabase } from '../../lib/auth/auth-test-database.ts';

test('adding client names keeps existing sessions valid and unnamed', async () => {
  const name = '0029_session_client_name.sql';
  const migrations = getMigrations();
  await withAuthTestDatabase({
    migrations: new Map([...migrations].filter(([file]) => file < name)),
    run: async (db) => {
      const now = new Date().toISOString();
      await db`insert into auth_user(id,name,email,emailVerified,createdAt,updatedAt)
        values ('owner','Owner','owner@example.org',1,${now},${now})`;
      await db`insert into auth_session(id,userId,token,expiresAt,createdAt,updatedAt,userAgent)
        values ('browser','owner','token','2099-01-01',${now},${now},'Browser agent')`;
      const [original] = await db`select * from auth_session`;
      await runMigrations({ db, migrations: new Map([[name, migrations.get(name)!]]) });
      const [upgraded] = await db`select * from auth_session`;
      expect(upgraded).toEqual({ ...original, clientName: null });
    },
  });
});
