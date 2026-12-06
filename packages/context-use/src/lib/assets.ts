import { resolve } from 'node:path';
import { type AssetFiles, readAssets } from './embedded-files.ts';
import { MIGRATION_ASSET_FOLDER } from './embedded-folders.ts';

export function getMigrations(): AssetFiles {
  const files = readAssets({
    folderName: MIGRATION_ASSET_FOLDER,
    folder: resolve(import.meta.dir, '../db/migrations'),
  });
  if (files.size === 0) {
    throw new Error(
      'Context Use migrations are missing. Compile the host with the assets from @context-use/context-use/build.',
    );
  }
  return files;
}
