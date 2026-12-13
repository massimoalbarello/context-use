import { expect, test } from 'bun:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpTransport } from '#backend/lib/mcp/transport.ts';
import type { Entity } from '#backend/models/entities/model.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import { createContextUseMcpServer } from '#backend/routes/mcp/server.ts';
import type { AssetsServiceContract } from '#backend/services/assets/service.ts';
import type { EntitiesServiceContract } from '#backend/services/entities/service.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import { registerMcpApp } from '../../../../apps/context-use/server/mcp-app/register.ts';
import {
  unusedAssetFacesService,
  unusedCollectionsService,
} from '../../../../packages/context-use/test/support/app.ts';
import {
  unusedAssetTransferCapabilities,
  unusedHypermediaRetrievalService,
  unusedKnowledgeProfilesService,
  unusedMcpRecordsService,
} from '../../../../packages/context-use/test/support/mcp.ts';

const NOW = '2026-09-01T12:00:00.000Z';
const ACCESS_TOKEN_LIFETIME_SECONDS = 60;
const MILLISECONDS_PER_SECOND = 1000;

function unexpectedCall(): never {
  throw new Error('Unexpected service call');
}

const entity: Entity = {
  archivedAt: null,
  publicId: null,
  publishedAt: null,
  id: 'internal-entity-id',
  readableId: 'luca-bianchi',
  name: 'Luca Bianchi',
  description: 'Researcher and collaborator',
  entityType: null,
  isSelf: false,
  image: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const entitiesService: EntitiesServiceContract = {
  preview: async () => ({ ...entity, collections: null, collectionDefinitions: [] }),
  setImage: unexpectedCall,
  removeImage: unexpectedCall,
  create: unexpectedCall,
  list: unexpectedCall,
  update: unexpectedCall,
  unarchive: unexpectedCall,
  archive: unexpectedCall,
};

const assetsService: AssetsServiceContract = {
  preview: unexpectedCall,
  faces: unusedAssetFacesService,
  create: unexpectedCall,
  list: unexpectedCall,
  detail: unexpectedCall,
  updateName: unexpectedCall,
  unarchive: unexpectedCall,
  archive: unexpectedCall,
  content: unexpectedCall,
};

const pagesService: KnowledgePagesServiceContract = {
  revision: unexpectedCall,
  diff: unexpectedCall,
  create: unexpectedCall,
  list: unexpectedCall,
  preview: unexpectedCall,
  detail: unexpectedCall,
  update: unexpectedCall,
  unarchive: unexpectedCall,
  archive: unexpectedCall,
};

const principal: McpClientAuthorizationPrincipal = {
  ownerId: 'owner-id',
  clientAuthorizationId: 'client-authorization-id',
  clientAuthorizationName: 'Codex',
};

function createTransports() {
  const serverTransport = createMcpTransport({
    createServer: ({ principal: authenticatedPrincipal }) =>
      createContextUseMcpServer({
        collectionsService: unusedCollectionsService,
        registerMcpApp,
        instanceOrigin: 'https://context-use.example',
        recordsService: unusedMcpRecordsService,
        principal: authenticatedPrincipal,
        assetsService,
        entitiesService,
        retrievalService: unusedHypermediaRetrievalService,
        pagesService,
        profilesService: unusedKnowledgeProfilesService,
        transferCapabilities: unusedAssetTransferCapabilities,
      }),
  });
  const clientTransport = new StreamableHTTPClientTransport(
    new URL('https://context-use.test/mcp'),
    {
      fetch: async (...[input, init]) =>
        await serverTransport.fetch({
          request: input instanceof Request ? input : new Request(input.toString(), init),
          accessToken: 'access-token',
          oauthClientId: 'oauth-client-id',
          scopes: ['context-use'],
          expiresAt:
            Math.floor(Date.now() / MILLISECONDS_PER_SECOND) + ACCESS_TOKEN_LIFETIME_SECONDS,
          resource: new URL('https://context-use.test/mcp'),
          principal,
        }),
    },
  );
  return { clientTransport, serverTransport };
}

test('an authenticated modern client discovers and calls tools over HTTP', async () => {
  const { clientTransport, serverTransport } = createTransports();
  const client = new Client(
    { name: 'context-use-test', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  );

  try {
    await client.connect(clientTransport);
    expect(client.getProtocolEra()).toBe('modern');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain('read_entity');

    const result = await client.callTool({
      name: 'read_entity',
      arguments: { address: 'context-use://entity/luca-bianchi' },
    });
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual(
      expect.objectContaining({
        address: 'context-use://entity/luca-bianchi',
        readableId: 'luca-bianchi',
        name: 'Luca Bianchi',
      }),
    );
  } finally {
    await client.close();
    await serverTransport.close();
  }
});

test.each(['2025-11-25', '2025-06-18'])(
  'an authenticated legacy-only client offering %s cannot connect',
  async (version) => {
    const { clientTransport, serverTransport } = createTransports();
    const client = new Client(
      { name: 'legacy-test', version: '1.0.0' },
      { versionNegotiation: { mode: 'legacy' }, supportedProtocolVersions: [version] },
    );
    try {
      await expect(client.connect(clientTransport)).rejects.toThrow(
        `Unsupported protocol version: ${version}`,
      );
    } finally {
      await client.close();
      await serverTransport.close();
    }
  },
);
