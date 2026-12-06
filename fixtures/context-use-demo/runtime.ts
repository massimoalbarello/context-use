import type { Database } from 'bun:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOpenSync, type OpenSyncRuntime } from '@context-use/open-sync';
import type { BunFile, SQL } from 'bun';
import {
  createSqliteReader,
  createSynchronousSqliteReader,
} from '../../packages/context-use/src/db/client.ts';
import { LOCAL_FACE_MODEL } from '../../packages/context-use/src/lib/face-analysis/models.ts';
import { createLocalStorage } from '../../packages/context-use/src/lib/storage/client.ts';
import { LocalStorage } from '../../packages/context-use/src/lib/storage/local-storage.ts';
import { SyncCatalog } from '../../packages/context-use/src/services/syncs/catalog.ts';
import { ManagedSyncsService } from '../../packages/context-use/src/services/syncs/managed.ts';
import { syncProviders } from '../../packages/context-use/src/services/syncs/sources/index.ts';
import { createDemoApp } from './app';
import { readOnlyStorage } from './read-only-storage';
import { createDemoResources } from './resources';

export async function openEmbeddedDemo({
  publicUrl,
  frontendAssetsService,
}: {
  publicUrl: URL;
  frontendAssetsService: Parameters<typeof createDemoApp>[0]['frontendAssetsService'];
}) {
  // Never consult DATA_FOLDER, auth secrets, or any existing instance's files.
  // Every boot extracts ONLY the compiled fixture snapshot into a fresh disposable directory.
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-public-demo-'));
  let database: SQL | undefined;
  let facesDatabase: Database | undefined;
  let sync: OpenSyncRuntime | undefined;
  try {
    const snapshotPrefix = 'demo-seed/';
    let extracted = false;
    for (const file of Bun.embeddedFiles as readonly BunFile[]) {
      if (file.name?.startsWith(snapshotPrefix)) {
        await Bun.write(join(dataFolder, file.name.slice(snapshotPrefix.length)), file);
        extracted = true;
      }
    }
    if (!extracted) {
      throw new Error('Run the compiled demo binary: BUILD_TARGET=host bun run build:demo');
    }
    database = createSqliteReader({ dataFolder });
    facesDatabase = createSynchronousSqliteReader({ dataFolder });
    const storage = readOnlyStorage(createLocalStorage({ dataFolder }));
    const catalog = new SyncCatalog(syncProviders);
    sync = await createOpenSync({
      dataDirectory: join(dataFolder, 'open-sync'),
      publicUrl: new URL('/api/open-sync', publicUrl).href,
      definitions: catalog.definitions,
      destinationTypes: {},
      authorize: () => null,
      canConfigureProviders: () => Promise.resolve(false),
    });
    const fetch = createDemoApp({
      managedSyncsService: new ManagedSyncsService({ sync, catalog }),
      resources: createDemoResources({
        database,
        facesDatabase,
        storage,
        crops: readOnlyStorage(new LocalStorage(join(dataFolder, 'face-crops'))),
        analyzer: {
          model: LOCAL_FACE_MODEL,
          status: async () => ({
            state: 'unavailable',
            downloaded: false,
            error: 'This read-only demo uses preprocessed images.',
            checkedAt: null,
          }),
          check: () => Promise.reject(new Error('Public demo cannot run face analysis')),
          analyze: () => Promise.reject(new Error('Public demo cannot run face analysis')),
        },
      }),
      frontendAssetsService,
    });
    return {
      fetch,
      async close() {
        await sync!.close();
        await database!.close();
        facesDatabase!.close();
        await rm(dataFolder, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await sync?.close();
    await database?.close();
    facesDatabase?.close();
    await rm(dataFolder, { recursive: true, force: true });
    throw error;
  }
}
