import { McpServer } from '@modelcontextprotocol/server';
import { builtInAgentName } from '#backend/models/history/model.ts';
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
import { showResourceTool } from './show-resource.ts';
import { collectTools, type ToolPrincipal, type ToolRegistry } from './tool-registry.ts';

type ToolServices = {
  assetsService: AssetsServiceContract;
  entitiesService: EntitiesServiceContract;
  retrievalService: Pick<HypermediaRetrievalServiceContract, 'search'>;
  collectionsService: CollectionsServiceContract;
  pagesService: KnowledgePagesServiceContract;
  profilesService: KnowledgeProfilesServiceContract;
  recordsService: Pick<RecordResourcesServiceContract, 'findResource'>;
  transferCapabilities: AssetTransferCapabilitiesContract;
};

function registerWorkspaceTools({
  server,
  principal,
  services,
  registerApp,
}: {
  server: ToolRegistry;
  principal: ToolPrincipal;
  services: ToolServices;
  registerApp?: () => void;
}) {
  const input = { server, principal, ...services };
  registerAssetTools(input);
  registerEntityTools(input);
  registerHypermediaRetrievalTools(input);
  registerCollectionTools(input);
  const external = 'clientAuthorizationId' in principal;
  registerKnowledgePageTools({ ...input, enableAppEditor: external && Boolean(registerApp) });
  if (external) {
    registerApp?.();
  } else {
    const tool = showResourceTool();
    server.registerTool(tool.name, tool.definition, tool.handle);
  }
  registerRecordTools(input);
}

export function agentWorkspaceTools({
  ownerId,
  providerName,
  services,
}: {
  ownerId: string;
  providerName: string;
  services: ToolServices;
}) {
  const principal = { ownerId, clientAuthorizationName: builtInAgentName(providerName) };
  return collectTools((server) => registerWorkspaceTools({ server, principal, services }));
}

export function createContextUseMcpServer({
  principal,
  instanceOrigin,
  registerMcpApp,
  ...services
}: ToolServices & {
  instanceOrigin: string;
  registerMcpApp?: (input: { server: McpServer; instanceOrigin: string }) => void;
  principal: ToolPrincipal;
}): McpServer {
  const server = new McpServer(
    { name: 'context-use', version: '1.0.0' },
    {
      instructions: `Context Use has tools to search and read knowledge pages, organize personal information, and save or retrieve files for later. ${COLLECTION_GUIDANCE}`,
    },
  );
  registerWorkspaceTools({
    server,
    principal,
    services,
    registerApp: registerMcpApp && (() => registerMcpApp({ server, instanceOrigin })),
  });
  return server;
}
