import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteDatabase, createSynchronousSqliteDatabase } from '#backend/db/client.ts';

test('every SQLite writer syncs rollback journal removal at commit', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'sqlite-durability-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataFolder, { recursive: true, force: true }));
  const db = await createSqliteDatabase({ dataFolder });
  resources.defer(() => db.close());
  const background = createSynchronousSqliteDatabase({ dataFolder });
  resources.defer(() => background.close());

  const extra = 3;
  const [mode] = await db.unsafe('PRAGMA synchronous');
  expect(mode.synchronous).toBe(extra);
  expect(background.query('PRAGMA synchronous').get()).toEqual({ synchronous: extra });
});
