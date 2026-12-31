import { McpServer } from '@modelcontextprotocol/server';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import type { AssetsServiceContract } from '#backend/services/assets/service.ts';
import type { CollectionsServiceContract } from '#backend/services/collections/service.ts';
import type { EntitiesServiceContract } from '#backend/services/entities/service.ts';
import type { HypermediaRetrievalServiceContract } from '#backend/services/hypermedia-retrieval/service.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import type { KnowledgeProfilesServiceContract } from '#backend/services/knowledge-profiles/service.ts';
import type { RecordResourcesServiceContract } from '#backend/services/records/service.ts';
import { registerAssetTools } from './assets/tools.ts';
import type { AssetTransferCapabilitiesContract } from './assets/transfer-capabilities.ts';
import { COLLECTION_GUIDANCE } from './collections/guidance.ts';
import { registerCollectionTools } from './collections/tools.ts';
import { registerEntityTools } from './entities/tools.ts';
import { registerHypermediaRetrievalTools } from './hypermedia-retrieval/tools.ts';
import { registerKnowledgePageTools } from './pages/tools.ts';
import { registerRecordTools } from './records/tools.ts';

export function createContextUseMcpServer({
  principal,
  assetsService,
  entitiesService,
  retrievalService,
  collectionsService,
  pagesService,
  profilesService,
  recordsService,
  transferCapabilities,
  instanceOrigin,
  registerMcpApp,
}: {
  instanceOrigin: string;
  registerMcpApp?: (input: { server: McpServer; instanceOrigin: string }) => void;
  principal: McpClientAuthorizationPrincipal;
  assetsService: AssetsServiceContract;
  entitiesService: EntitiesServiceContract;
  retrievalService: Pick<HypermediaRetrievalServiceContract, 'search'>;
  collectionsService: CollectionsServiceContract;
  pagesService: KnowledgePagesServiceContract;
  profilesService: KnowledgeProfilesServiceContract;
  recordsService: Pick<RecordResourcesServiceContract, 'findResource'>;
  transferCapabilities: AssetTransferCapabilitiesContract;
}): McpServer {
  const server = new McpServer(
    { name: 'context-use', version: '1.0.0' },
    {
      instructions: `Context Use has tools to search and read knowledge pages, organize personal information, and save or retrieve files for later. ${COLLECTION_GUIDANCE}`,
    },
  );
  registerAssetTools({ server, principal, assetsService, transferCapabilities });
  registerEntityTools({ server, principal, entitiesService, profilesService });
  registerHypermediaRetrievalTools({ server, principal, retrievalService });
  registerCollectionTools({ server, principal, collectionsService, pagesService });
  registerKnowledgePageTools({
    server,
    principal,
    pagesService,
    enableAppEditor: Boolean(registerMcpApp),
  });
  registerMcpApp?.({ server, instanceOrigin });
  registerRecordTools({ server, principal, recordsService });
  return server;
}
