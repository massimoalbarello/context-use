import { join, resolve } from 'node:path';

const backend = resolve(import.meta.dir, '../..');
export const migrationDirectory = join(backend, 'src/db/migrations');
