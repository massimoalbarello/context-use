import { join } from 'node:path';
import { createOpenSync } from '@context-use/open-sync';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { createLogger } from '#backend/lib/logger.ts';
import type { ContextUseOptions } from '#backend/main.ts';
import { LOCAL_RECORD_DESTINATION } from '#backend/models/syncs/managed.ts';
import {
  createSyncRoutes,
  OPEN_SYNC_PATH,
  type SyncProviderLocation,
} from '#backend/routes/syncs.ts';
import { SyncCatalog } from '#backend/services/syncs/catalog.ts';
import { localRecordDestination } from '#backend/services/syncs/destinations/local/definition.ts';
import { syncEventLogger } from '#backend/services/syncs/logging.ts';
import { ManagedSyncsService } from '#backend/services/syncs/managed.ts';
import { syncProviders } from '#backend/services/syncs/sources/index.ts';

/** Requires @context-use/open-sync. Compiled hosts also need openSyncBuild and cron dispatch. */
export function openSync({
  providerLocation,
}: {
  providerLocation: SyncProviderLocation;
}): NonNullable<ContextUseOptions['sync']> {
  return async ({ dataDirectory, publicUrl, auth, upsertRecord, importAsset }) => {
    const catalog = new SyncCatalog(syncProviders);
    const sync = await createOpenSync({
      onEvent: syncEventLogger(createLogger({ scope: 'sync' })),
      dataDirectory: join(dataDirectory, 'open-sync'),
      publicUrl: new URL(OPEN_SYNC_PATH, publicUrl).href,
      authorize: async (request) => {
        const session = await auth.getSession({ headers: request.headers });
        return session?.user.id === OWNER_USER_ID
          ? { actorId: session.user.id, ownerId: session.user.id }
          : null;
      },
      canConfigureProviders: (scope) =>
        Promise.resolve(scope.actorId === OWNER_USER_ID && scope.actorId === scope.ownerId),
      definitions: catalog.definitions,
      destinationTypes: {
        [LOCAL_RECORD_DESTINATION]: localRecordDestination({
          upsertRecord,
          importAsset,
          ownerId: OWNER_USER_ID,
          definitions: catalog.definitions,
        }),
      },
    });
    return {
      routes: () =>
        createSyncRoutes({
          auth,
          syncProviderLocation: providerLocation,
          fetch: sync.fetch,
          syncs: new ManagedSyncsService({ sync, catalog }),
        }),
      start: () => sync.start(),
      close: () => sync.close(),
    };
  };
}
