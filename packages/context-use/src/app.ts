import { openapi } from '@elysiajs/openapi';
import { Elysia } from 'elysia';
import { z } from 'zod';
import { type Auth, sessionSecuritySchemes } from '#backend/lib/auth/better-auth.ts';
import { elysiaErrorHandler } from '#backend/lib/errors.ts';
import type { McpTransportContract } from '#backend/lib/mcp/transport.ts';
import type { RequestLogger } from '#backend/lib/request-logger.ts';
import { createRequestResponsePlugin } from '#backend/lib/request-response.ts';
import { apiKeySecuritySchemes } from '#backend/routes/api/api-keys/model.ts';
import { createApiController } from '#backend/routes/api/controller.ts';
import { createAuthDiscoveryController } from '#backend/routes/auth-discovery/controller.ts';
import type { AssetTransferCapabilitiesContract } from '#backend/routes/mcp/assets/transfer-capabilities.ts';
import { createAssetTransferController } from '#backend/routes/mcp/assets/transfer-controller.ts';
import { createMcpController } from '#backend/routes/mcp/controller.ts';
import {
  createSyncCallbacks,
  type SyncFetch,
  type SyncProviderLocation,
} from '#backend/routes/sync-callbacks.ts';
import type {
  ApiKeyAuthenticationContract,
  ApiKeysServiceContract,
} from '#backend/services/api-keys/service.ts';
import type { AssetsServiceContract } from '#backend/services/assets/service.ts';
import type { CollectionsServiceContract } from '#backend/services/collections/service.ts';
import type { EntitiesServiceContract } from '#backend/services/entities/service.ts';
import type { HealthServiceContract } from '#backend/services/health/service.ts';
import type { HistoryServiceContract } from '#backend/services/history/service.ts';
import type { HypermediaRetrievalServiceContract } from '#backend/services/hypermedia-retrieval/service.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import type { KnowledgeProfilesServiceContract } from '#backend/services/knowledge-profiles/service.ts';
import type { McpClientAuthorizationsServiceContract } from '#backend/services/mcp-client-authorizations/service.ts';
import type { OwnerRegistrationServiceContract } from '#backend/services/owner-registration/service.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';
import type { PublicSiteServiceContract } from '#backend/services/public-site/service.ts';
import type { PublicationApprovalServiceContract } from '#backend/services/publications/approval-service.ts';
import type {
  RecordResourcesServiceContract,
  RecordsIngestionContract,
} from '#backend/services/records/service.ts';
import type { ManagedSyncsServiceContract } from '#backend/services/syncs/managed.ts';
import { createPublicController } from './routes/public/controller.ts';

// Pinned rather than left to the plugin's default: the frontend links to it and the dev
// server proxies it.
const OPENAPI_PATH = '/openapi';

export function createHeadlessApp({
  publicSite,
  publicResourcesService,
  requestLogger,
  auth,
  assetsService,
  assetTransferCapabilities,
  entitiesService,
  collectionsService,
  historyService,
  healthService,
  retrievalService,
  mcpClientAuthorizationsService,
  mcpServerUrl,
  mcpTransport,
  ownerRegistrationService,
  pagesService,
  profilesService,
  publicationApprovalService,
  publicSiteService,
  recordsService,
  apiKeysService,
  managedSyncsService,
  syncFetch,
  syncProviderLocation,
}: {
  publicResourcesService: PublicResourcesServiceContract;
  publicSite: Omit<Parameters<typeof createPublicController>[0], 'publicResourcesService'>;
  auth: Auth;
  requestLogger?: RequestLogger;
  syncFetch: SyncFetch;
  syncProviderLocation: SyncProviderLocation;
  managedSyncsService: ManagedSyncsServiceContract;
  assetsService: AssetsServiceContract;
  assetTransferCapabilities: AssetTransferCapabilitiesContract;
  entitiesService: EntitiesServiceContract;
  collectionsService: CollectionsServiceContract;
  historyService: HistoryServiceContract;
  healthService: HealthServiceContract;
  retrievalService: HypermediaRetrievalServiceContract;
  mcpClientAuthorizationsService: McpClientAuthorizationsServiceContract;
  mcpServerUrl: string;
  mcpTransport: McpTransportContract;
  ownerRegistrationService: OwnerRegistrationServiceContract;
  pagesService: KnowledgePagesServiceContract;
  profilesService: KnowledgeProfilesServiceContract;
  publicationApprovalService: PublicationApprovalServiceContract;
  publicSiteService: PublicSiteServiceContract;
  recordsService: RecordsIngestionContract & RecordResourcesServiceContract;
  apiKeysService: ApiKeyAuthenticationContract & ApiKeysServiceContract;
}) {
  return new Elysia()
    .onError(elysiaErrorHandler)
    .use(createRequestResponsePlugin({ requestLogger }))
    .use(
      openapi({
        path: OPENAPI_PATH,
        mapJsonSchema: { zod: z.toJSONSchema },
        documentation: {
          info: {
            title: 'Context Use API',
            description: 'Manage personal context and linked knowledge pages.',
            version: '1.0.0',
          },
          tags: [
            {
              name: 'Publications',
              description: 'Publication status and owner passkey authorization.',
            },
            {
              name: 'Assets',
              description: 'Uploaded files embedded in or attached to knowledge pages.',
            },
            {
              name: 'Entities',
              description: 'Stable coordinates mentioned by knowledge pages.',
            },
            {
              name: 'Collections',
              description: 'Private collections and their ordered property schemas.',
            },
            {
              name: 'Pages',
              description: 'Versioned Markdown knowledge pages and their links.',
            },
            {
              name: 'Records',
              description: 'Markdown records delivered by trusted external services.',
            },
            {
              name: 'MCP clients',
              description: 'Owner-approved MCP clients and their authorization lifecycle.',
            },
            {
              name: 'Owner registration',
              description: 'Whether this Context Use instance has been claimed with a passkey.',
            },
            {
              name: 'Profile',
              description: 'The entity representing the owner of this knowledge base.',
            },
            {
              name: 'Health',
              description: 'Liveness of the server and its database.',
            },
            {
              name: 'Hypermedia',
              description: 'Search across typed knowledge resources.',
            },
            {
              name: 'API keys',
              description: 'Credentials authorized to access native write APIs.',
            },
          ],
          components: {
            securitySchemes: {
              ...sessionSecuritySchemes,
              ...apiKeySecuritySchemes,
            },
          },
        },
      }),
    )
    .use(
      createSyncCallbacks({
        auth,
        fetch: syncFetch,
        syncs: managedSyncsService,
        syncProviderLocation,
      }),
    )
    .use(createPublicController({ ...publicSite, publicResourcesService }))
    .use(createAuthDiscoveryController({ auth }))
    .use(
      createAssetTransferController({
        assetsService,
        transferCapabilities: assetTransferCapabilities,
      }),
    )
    .use(
      createMcpController({
        auth,
        clientAuthorizationsService: mcpClientAuthorizationsService,
        transport: mcpTransport,
      }),
    )
    .use(
      createApiController({
        auth,
        assetsService,
        entitiesService,
        collectionsService,
        historyService,
        healthService,
        retrievalService,
        mcpClientAuthorizationsService,
        mcpServerUrl,
        ownerRegistrationService,
        pagesService,
        pagePreview: {
          publicResourcesService,
          render: publicSite.renderer?.pagePreview,
          siteName: publicSite.siteName,
        },
        profilesService,
        publicationApprovalService,
        publicSiteService,
        recordsService,
        apiKeysService,
        managedSyncsService,
      }),
    );
}
