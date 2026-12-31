import {
  assertHostedStore,
  openLocalOwner,
} from '#backend/repositories/owner-registration/local.ts';
import { localTransport } from '#backend/routes/local.ts';
import type { PublicSiteOptions } from './routes/public/discovery-controller.ts';

export { API_PATH } from './lib/api-path.ts';
export { MCP_ROUTE_PATH } from './lib/auth/better-auth.ts';
export { elysiaErrorHandler, NotFoundError } from './lib/errors.ts';
export type { PublicHtmlRenderer } from './routes/public/renderer.ts';
export { publicNotFound } from './routes/public/response.ts';

import type { AnyElysia } from 'elysia';
import { createHeadlessApp } from '#backend/app.ts';
import { createSqliteDatabase, createSqliteReader } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import type { customFaceRecognition } from '#backend/face-recognition/main.ts';
import { loadAuthSecret } from '#backend/lib/auth/auth-secret.ts';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { createAuth, localAuth, mcpServerUrl } from '#backend/lib/auth/better-auth.ts';
import { fetchClientMetadataResource } from '#backend/lib/auth/client-metadata-resource.ts';
import { createOwnerAuth } from '#backend/lib/auth/owner-auth.ts';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { passkeyConfiguration } from '#backend/lib/auth/passkey-configuration.ts';
import { createLogger } from '#backend/lib/logger.ts';
import { createMcpTransport } from '#backend/lib/mcp/transport.ts';
import { createRequestLogger } from '#backend/lib/request-logger.ts';
import { createLocalStorage } from '#backend/lib/storage/client.ts';
import { MAX_ASSET_BYTES } from '#backend/models/assets/model.ts';
import { ApiKeysRepository } from '#backend/repositories/api-keys/repository.ts';
import { AssetsRepository } from '#backend/repositories/assets/repository.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { EntitiesRepository } from '#backend/repositories/entities/repository.ts';
import { HealthRepository } from '#backend/repositories/health/repository.ts';
import { HistoryRepository } from '#backend/repositories/history/repository.ts';
import { HypermediaRetrievalRepository } from '#backend/repositories/hypermedia-retrieval/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { KnowledgeProfilesRepository } from '#backend/repositories/knowledge-profiles/repository.ts';
import { McpClientAuthorizationsRepository } from '#backend/repositories/mcp-client-authorizations/repository.ts';
import { OwnerRegistrationRepository } from '#backend/repositories/owner-registration/repository.ts';
import { PublicResourcesRepository } from '#backend/repositories/public-resources/repository.ts';
import { PublicSiteRepository } from '#backend/repositories/public-site/repository.ts';
import { PublicationApprovalsRepository } from '#backend/repositories/publications/approvals.ts';
import { PublicationsRepository } from '#backend/repositories/publications/repository.ts';
import { RecordsRepository } from '#backend/repositories/records/repository.ts';
import { AssetTransferCapabilities } from '#backend/routes/mcp/assets/transfer-capabilities.ts';
import { createContextUseMcpServer } from '#backend/routes/mcp/server.ts';
import { ApiKeysService } from '#backend/services/api-keys/service.ts';
import { AssetsService } from '#backend/services/assets/service.ts';
import { CollectionsService } from '#backend/services/collections/service.ts';
import { EntitiesService } from '#backend/services/entities/service.ts';
import { HealthService } from '#backend/services/health/service.ts';
import { HistoryService } from '#backend/services/history/service.ts';
import { HypermediaRetrievalService } from '#backend/services/hypermedia-retrieval/service.ts';
import { seedGettingStarted } from '#backend/services/knowledge-pages/seed-getting-started.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';
import { KnowledgeProfilesService } from '#backend/services/knowledge-profiles/service.ts';
import { McpClientAuthorizationsService } from '#backend/services/mcp-client-authorizations/service.ts';
import type { OwnerRegistrationServiceContract } from '#backend/services/owner-registration/service.ts';
import { OwnerRegistrationService } from '#backend/services/owner-registration/service.ts';
import { PublicResourcesService } from '#backend/services/public-resources/service.ts';
import { PublicSiteService } from '#backend/services/public-site/service.ts';
import { PublicationApprovalService } from '#backend/services/publications/approval-service.ts';
import { RecordsService } from '#backend/services/records/service.ts';

const BYTES_PER_KIBIBYTE = 1024;
const REQUEST_BODY_OVERHEAD_KIBIBYTES = 64;
const REQUEST_BODY_OVERHEAD_BYTES = REQUEST_BODY_OVERHEAD_KIBIBYTES * BYTES_PER_KIBIBYTE;

export const maxRequestBodySize = MAX_ASSET_BYTES + REQUEST_BODY_OVERHEAD_BYTES;

export interface ContextUseOptions {
  dataDirectory: string;
  publicUrl: URL;
  /** Host pages for interactive login and MCP authorization. */
  authPages: Parameters<typeof createAuth>[0]['authPages'];
  /** Supply openSync() from @context-use/context-use/open-sync to enable managed syncs. */
  sync?: (input: {
    dataDirectory: string;
    publicUrl: URL;
    auth: Auth;
    upsertRecord: RecordsService['upsert'];
    importAsset: AssetsService['import'];
  }) => Promise<{
    routes(): AnyElysia;
    start(): Promise<void>;
    close(): Promise<void>;
  }>;
  publicSite?: PublicSiteOptions;
  authSecret?: string;
  ownerSetupHash?: string;
  nibrunHostname?: string;
  /** Omit to skip analysis. Use faceRecognition() from @context-use/context-use/face-recognition
   * or customFaceRecognition() from @context-use/context-use/face-recognition/custom.
   */
  faceRecognition?: ReturnType<typeof customFaceRecognition>;
  registerMcpApp?: Parameters<typeof createContextUseMcpServer>[0]['registerMcpApp'];
}

export interface ContextUse {
  app: ReturnType<typeof createHeadlessApp>;
  getSession: Auth['getSession'];
  ownerRegistration: OwnerRegistrationServiceContract;
  close(): Promise<void>;
}

/** Opens a single owner's store and starts its workers. Mount app or serve app.fetch.
 * Stop accepting requests before awaiting close(). Compiled hosts using Open Sync must dispatch
 * @context-use/context-use/cron before opening the store.
 */
export function createContextUse(options: ContextUseOptions): Promise<ContextUse> {
  return openWorkspace({ options, host: 'hosted' });
}

type LocalWorkspaceOptions = Pick<
  ContextUseOptions,
  'dataDirectory' | 'publicUrl' | 'authPages' | 'registerMcpApp'
>;
type LocalWorkspace = ReturnType<typeof localTransport> & {
  workspaceId: string;
  close(): Promise<void>;
};

export function createLocalWorkspace({
  dataDirectory,
  publicUrl,
  authPages,
  registerMcpApp,
}: LocalWorkspaceOptions) {
  if (
    publicUrl.protocol !== 'http:' ||
    publicUrl.hostname !== '127.0.0.1' ||
    !publicUrl.port ||
    publicUrl.href !== `${publicUrl.origin}/`
  ) {
    throw new Error('A local workspace requires an explicit IPv4 loopback origin');
  }
  return openWorkspace({
    options: { dataDirectory, publicUrl, authPages, registerMcpApp },
    host: 'local',
  });
}

function openWorkspace(input: {
  options: LocalWorkspaceOptions;
  host: 'local';
}): Promise<LocalWorkspace>;
function openWorkspace(input: { options: ContextUseOptions; host: 'hosted' }): Promise<ContextUse>;
async function openWorkspace({
  options,
  host,
}: {
  options: ContextUseOptions;
  host: 'hosted' | 'local';
}): Promise<LocalWorkspace | ContextUse> {
  const { dataDirectory, publicUrl, nibrunHostname, authPages } = options;
  const { value: secret } = await loadAuthSecret({
    dataFolder: dataDirectory,
    environmentSecret: options.authSecret,
  });
  const requestLogger = createRequestLogger(createLogger({ scope: 'http' }));
  const resources = new AsyncDisposableStack();
  try {
    const database = await createSqliteDatabase({ dataFolder: dataDirectory });
    resources.defer(() => database.close());
    await runMigrations({ db: database });

    if (host === 'hosted') {
      await assertHostedStore(database);
    }
    const storage = createLocalStorage({ dataFolder: dataDirectory });
    const retrievalDatabase = createSqliteReader({ dataFolder: dataDirectory });
    resources.defer(() => retrievalDatabase.close());
    const retrievalRepository = new HypermediaRetrievalRepository({
      database: retrievalDatabase,
      storage,
    });
    const retrievalService = new HypermediaRetrievalService({
      retrieval: retrievalRepository,
    });
    const assetsRepository = new AssetsRepository(database);
    const entitiesRepository = new EntitiesRepository(database);
    const faces = await options.faceRecognition?.({
      dataDirectory,
      assets: assetsRepository,
      entities: entitiesRepository,
      storage,
    });
    if (faces) {
      resources.defer(() => faces.close());
    }
    const assetsService = new AssetsService({
      onAssetSaved: faces?.onAssetSaved,
      assets: assetsRepository,
      storage,
    });
    const assetTransferCapabilities = new AssetTransferCapabilities({ baseUrl: publicUrl });

    const pagesRepository = new KnowledgePagesRepository(database);
    const entitiesService = new EntitiesService({
      assets: assetsRepository,
      onPersonPortraitAvailable: faces?.onPersonPortraitAvailable,
      entities: entitiesRepository,
    });
    const healthService = new HealthService(new HealthRepository(database));
    // Bun SQLite exposes in-flight transactions to unrelated queries on the same connection.
    // RecordsRepository serializes its own operations; other capabilities use the primary connection.
    const recordsDatabase = await createSqliteDatabase({ dataFolder: dataDirectory });
    resources.defer(() => recordsDatabase.close());
    const recordsRepository = new RecordsRepository(recordsDatabase);
    const recordsService = new RecordsService({ records: recordsRepository, storage });
    const collectionsService = new CollectionsService(new CollectionsRepository(database));
    const pagesService = new KnowledgePagesService({
      pages: pagesRepository,
      storage,
    });
    const profilesRepository = new KnowledgeProfilesRepository(database);
    const profilesService = new KnowledgeProfilesService(profilesRepository);
    const mcpClientAuthorizationsService = new McpClientAuthorizationsService({
      clientAuthorizations: new McpClientAuthorizationsRepository(database),
      onApproved: (ownerId) =>
        seedGettingStarted({ ownerId, profiles: profilesRepository, pages: pagesService }),
    });
    const mcpTransport = createMcpTransport({
      createServer: ({ principal }) =>
        createContextUseMcpServer({
          registerMcpApp: options.registerMcpApp,
          instanceOrigin: publicUrl.origin,
          principal,
          assetsService,
          entitiesService,
          retrievalService,
          collectionsService,
          pagesService,
          profilesService,
          recordsService,
          transferCapabilities: assetTransferCapabilities,
        }),
    });
    resources.defer(() => mcpTransport.close());
    const authInput: Parameters<typeof createAuth>[0] = {
      authPages,
      requestLogger,
      getMcpAuthorizationId: async (input) =>
        (await mcpClientAuthorizationsService.authenticate(input))?.clientAuthorizationId ?? null,
      database,
      baseUrl: publicUrl,
      nibrunHostname,
      secret,
      fetchClientMetadataResource,
    };
    const services = {
      collectionsService,
      historyService: new HistoryService(new HistoryRepository(retrievalDatabase)),
      assetsService,
      assetTransferCapabilities,
      entitiesService,
      healthService,
      retrievalService,
      mcpClientAuthorizationsService,
      mcpServerUrl: mcpServerUrl({ baseUrl: publicUrl }),
      mcpTransport,
      pagesService,
      profilesService,
      recordsService,
    };
    let closing: Promise<void> | undefined;
    const close = () => (closing ??= resources.disposeAsync());
    if (host === 'local') {
      const workspaceId = await openLocalOwner(database);
      const local = await localAuth(authInput);
      resources.defer(local.close);
      return {
        workspaceId,
        close,
        ...localTransport({
          ...services,
          auth: createOwnerAuth(local.auth),
          cookie: local.cookie,
          origin: publicUrl.origin,
        }),
      };
    }

    const apiKeysService = new ApiKeysService({
      keys: new ApiKeysRepository(database),
    });
    const ownerRegistrationService = new OwnerRegistrationService({
      registration: new OwnerRegistrationRepository(database),
      setupCodeRequired: options.ownerSetupHash !== undefined,
    });
    const auth = createOwnerAuth(
      createAuth({ ...authInput, ownerSetupHash: options.ownerSetupHash }),
    );
    const publicResourcesService = new PublicResourcesService({
      resources: new PublicResourcesRepository(database),
      storage,
    });
    const publicationApprovalService = new PublicationApprovalService({
      publications: new PublicationsRepository(database),
      approvals: new PublicationApprovalsRepository(database),
      passkeys: passkeyConfiguration({ baseUrl: publicUrl, nibrunHostname }),
    });
    const app = createHeadlessApp({
      publicResourcesService,
      publicSite: {
        ...options.publicSite,
        publicOrigin: publicUrl.origin,
        publicOwnerId: OWNER_USER_ID,
      },
      requestLogger,
      ...services,
      auth,
      ownerRegistrationService,
      publicationApprovalService,
      publicSiteService: new PublicSiteService(new PublicSiteRepository(database)),
      apiKeysService,
    });
    if (options.sync) {
      const sync = await options.sync({
        dataDirectory,
        publicUrl,
        auth,
        upsertRecord: (input) => recordsService.upsert(input),
        importAsset: (input) => assetsService.import(input),
      });
      resources.defer(() => sync.close());
      app.use(sync.routes());
      await sync.start();
    }
    if (faces) {
      app.use(faces.routes(auth));
      faces.start();
    }
    return {
      app,
      getSession: auth.getSession,
      ownerRegistration: ownerRegistrationService,
      close,
    };
  } catch (error) {
    await resources.disposeAsync();
    throw error;
  }
}
