import type { Database } from 'bun:sqlite';
import { basename, join } from 'node:path';
import { type AssetFiles, readAssets } from '@context-use/context-use/embedded-files';

const versionDigits = 4;
export const clientMigrationDirectory = join(import.meta.dir, 'client-migrations');

export async function migrate({
  db,
  initialize,
  files = readAssets({
    folderName: basename(clientMigrationDirectory),
    folder: clientMigrationDirectory,
  }),
}: {
  db: Database;
  initialize: () => void;
  files?: AssetFiles;
}) {
  const scripts: string[] = [];
  for (const [name, file] of files) {
    if (!name.endsWith('.sql')) {
      continue;
    }
    // Existing client.db files use SQLite's user_version, starting at 1.
    const expected = String(scripts.length + 1).padStart(versionDigits, '0');
    if (!name.startsWith(`${expected}_`)) {
      throw new Error(`Expected client migration ${expected}, found ${name}.`);
    }
    scripts.push(await file.text());
  }
  if (!scripts.length) {
    throw new Error('Context Use client migrations are missing.');
  }
  db.exec('PRAGMA foreign_keys=ON');
  db.transaction(() => {
    const version = db
      .query<{ user_version: number }, []>('PRAGMA user_version')
      .get()!.user_version;
    if (version < 0 || version > scripts.length) {
      throw new Error('Update Context Use to open this client database.');
    }
    for (const sql of scripts.slice(version)) {
      db.exec(sql);
    }
    if (!version) {
      initialize();
    }
    if (version < scripts.length) {
      db.exec(`PRAGMA user_version=${scripts.length}`);
    }
  }).immediate();
}
