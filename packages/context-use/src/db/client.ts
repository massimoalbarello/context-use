import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { SQL } from 'bun';
import { ensureDir } from '#backend/lib/filesystem.ts';

export const DATABASE_FILE_NAME = 'app.db';
// In DELETE journal mode the directory entry for the rollback journal must
// also be synced. Otherwise an immediate VM stop can undo an acknowledged save.
const COMMIT_DURABILITY = 'PRAGMA synchronous = EXTRA';

/** A separate connection keeps retrieval outside canonical write transactions. */
export function createSqliteReader({ dataFolder }: { dataFolder: string }): SQL {
  return new SQL({
    adapter: 'sqlite',
    filename: join(dataFolder, DATABASE_FILE_NAME),
    readonly: true,
  });
}

export function createSynchronousSqliteReader({ dataFolder }: { dataFolder: string }): Database {
  return new Database(join(dataFolder, DATABASE_FILE_NAME), { readonly: true });
}

export async function createSqliteDatabase({
  dataFolder,
  create = true,
}: {
  dataFolder: string;
  create?: boolean;
}): Promise<SQL> {
  if (create) {
    ensureDir(dataFolder);
  }
  const database = new SQL({
    adapter: 'sqlite',
    filename: join(dataFolder, DATABASE_FILE_NAME),
    create,
    readwrite: true,
  });

  try {
    // SQLite defaults this off per connection, leaving every `on delete cascade` decorative.
    // The sqlite adapter holds a single connection, so once here covers every query.
    await database.unsafe('PRAGMA foreign_keys = ON');
    await database.unsafe(COMMIT_DURABILITY);
    return database;
  } catch (error) {
    await database.close();
    throw error;
  }
}

/** A short synchronous writer for background publications; callers retry contention between transactions. */
export function createSynchronousSqliteDatabase({ dataFolder }: { dataFolder: string }): Database {
  ensureDir(dataFolder);
  const database = new Database(join(dataFolder, DATABASE_FILE_NAME));
  database.exec('PRAGMA foreign_keys = ON');
  database.exec(COMMIT_DURABILITY);
  return database;
}

export function copyDatabase({ dataFolder, copy }: { dataFolder: string; copy: string }) {
  const source = createSynchronousSqliteReader({ dataFolder });
  try {
    source.query('VACUUM INTO ?').run(copy);
  } finally {
    source.close();
  }
}
