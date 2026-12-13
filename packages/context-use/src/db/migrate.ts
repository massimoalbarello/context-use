import type { SQL } from 'bun';
import { getMigrations } from '#backend/lib/assets.ts';
import { createLogger } from '#backend/lib/logger.ts';

const logger = createLogger({ scope: 'db/migrate' });

const MIGRATIONS_TABLE = '__migrations';
const MIGRATION_FILE_EXTENSION = '.sql';

async function ensureMigrationsTable(db: SQL): Promise<void> {
  await db.unsafe(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      name       text PRIMARY KEY,
      applied_at text NOT NULL
    )
  `);
}

async function appliedMigrations(db: SQL): Promise<Set<string>> {
  const rows = (await db.unsafe(`SELECT name FROM ${MIGRATIONS_TABLE}`)) as Array<{
    name: string;
  }>;
  return new Set(rows.map((row) => row.name));
}

async function applyMigration({
  db,
  name,
  file,
}: {
  db: SQL;
  name: string;
  file: Blob;
}): Promise<void> {
  const ddl = await file.text();

  await db.begin(async (tx) => {
    // Bun SQLite prepares just the first statement when a batch includes SELECT.
    // Explicit boundaries keep table rebuilds atomic without parsing SQL or splitting triggers.
    for (const batch of ddl.split(/^-- statement-breakpoint\r?$/m)) {
      await tx.unsafe(batch);
    }
    await tx.unsafe(`INSERT INTO ${MIGRATIONS_TABLE} (name, applied_at) VALUES ($1, $2)`, [
      name,
      new Date().toISOString(),
    ]);
  });

  logger.info(`applied: ${name}`);
}

// Migrations run once at startup, on the same client the app uses: SQLite is a
// single file, so a second connection would only add write-lock contention.
export async function runMigrations({
  db,
  migrations = getMigrations(),
}: {
  db: SQL;
  migrations?: Map<string, Blob>;
}): Promise<void> {
  await ensureMigrationsTable(db);
  const applied = await appliedMigrations(db);

  for (const [name, file] of migrations) {
    if (!name.endsWith(MIGRATION_FILE_EXTENSION) || applied.has(name)) {
      continue;
    }

    await applyMigration({ db, name, file });
  }

  logger.info('migrations applied');
}
