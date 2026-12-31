import { expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { RESOURCE_URI_META_KEY } from '@modelcontextprotocol/ext-apps/server';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import type { SQL } from 'bun';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import { OWNER_SYNTHETIC_EMAIL, OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { EMBEDDABLE_ASSET_MEDIA_TYPES } from '#backend/models/assets/presentation.ts';
import type { Entity } from '#backend/models/entities/model.ts';
import { MAX_CHANGE_MESSAGE_LENGTH } from '#backend/models/history/model.ts';
import { createPageDocument } from '#backend/models/knowledge-pages/document.ts';
import { parseKnowledgePageMarkdown } from '#backend/models/knowledge-pages/markdown.ts';
import {
  type KnowledgePage,
  type KnowledgePageReference,
  MAX_KNOWLEDGE_PAGE_CHARACTERS,
} from '#backend/models/knowledge-pages/model.ts';
import { temporalBoundsFrom } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import { AssetsRepository } from '#backend/repositories/assets/repository.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { EntitiesRepository } from '#backend/repositories/entities/repository.ts';
import { HypermediaRetrievalRepository } from '#backend/repositories/hypermedia-retrieval/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { KnowledgeProfilesRepository } from '#backend/repositories/knowledge-profiles/repository.ts';
import { PublicationsRepository } from '#backend/repositories/publications/repository.ts';
import {
  CollectionListSchema,
  CollectionResultsSchema,
} from '#backend/routes/mcp/collections/model.ts';
import { createContextUseMcpServer } from '#backend/routes/mcp/server.ts';
import { AssetsService, type AssetsServiceContract } from '#backend/services/assets/service.ts';
import {
  CollectionsService,
  type CollectionsServiceContract,
} from '#backend/services/collections/service.ts';
import {
  EntitiesService,
  type EntitiesServiceContract,
} from '#backend/services/entities/service.ts';
import type { HypermediaRetrievalServiceContract } from '#backend/services/hypermedia-retrieval/service.ts';
import { HypermediaRetrievalService } from '#backend/services/hypermedia-retrieval/service.ts';
import { seedGettingStarted } from '#backend/services/knowledge-pages/seed-getting-started.ts';
import {
  KnowledgePagesService,
  type KnowledgePagesServiceContract,
} from '#backend/services/knowledge-pages/service.ts';
import type { KnowledgeProfilesServiceContract } from '#backend/services/knowledge-profiles/service.ts';
import type { RecordResourcesServiceContract } from '#backend/services/records/service.ts';
import { registerMcpApp } from '../../../../apps/context-use/server/mcp-app/register.ts';
import { unusedCollectionsService } from '../../../../packages/context-use/test/support/app.ts';
import {
  unusedAssetTransferCapabilities,
  unusedHypermediaRetrievalService,
  unusedKnowledgeProfilesService,
  unusedMcpRecordsService,
} from '../../../../packages/context-use/test/support/mcp.ts';
import { expectNoInternalResourceIds } from '../../../../packages/context-use/test/support/public-api.ts';

const INTERNAL_ENTITY_ID = '01900000-0000-7000-8000-000000000001';
const INTERNAL_PAGE_ID = '01900000-0000-7000-8000-000000000002';
const INTERNAL_CLIENT_AUTHORIZATION_ID = '01900000-0000-7000-8000-000000000003';
const NOW = '2026-09-01T12:00:00.000Z';
const MAX_HYPERMEDIA_CURATION_GUIDE_WORDS = 850;

function unexpectedCall(): never {
  throw new Error('Unexpected MCP service call');
}

const entity: Entity = {
  archivedAt: null,
  publicId: null,
  publishedAt: null,
  id: INTERNAL_ENTITY_ID,
  readableId: 'luca-bianchi',
  name: 'Luca Bianchi',
  description: 'Researcher and collaborator',
  entityType: null,
  isSelf: false,
  image: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const page: KnowledgePage = {
  collections: null,
  collectionDefinitions: [],
  archivedAt: null,
  publicId: null,
  publishedAt: null,
  publishedRevisionNumber: null,
  id: INTERNAL_PAGE_ID,
  readableId: 'growth-playbook',
  title: 'Growth playbook',
  excerpt: 'Run the feedback loop.',
  temporalCoverage: '2025-03/..',
  revisionNumber: 2,
  createdAt: NOW,
  updatedAt: NOW,
  markdown: '# Growth playbook\n\nRun the feedback loop.',
  mentions: [entity],
  references: [],
  recordReferences: [],
  backlinks: [],
  assetUsages: [],
  revisions: [
    {
      revisionNumber: 2,
      title: 'Growth playbook',
      temporalCoverage: '2025-03/..',
      author: { kind: 'mcp_client', name: 'Research agent' },
      createdAt: NOW,
    },
  ],
};

const principal: McpClientAuthorizationPrincipal = {
  ownerId: 'owner-a',
  clientAuthorizationId: INTERNAL_CLIENT_AUTHORIZATION_ID,
  clientAuthorizationName: 'Research agent',
};

const unusedAssetsService: AssetsServiceContract = {
  preview: unexpectedCall,
  create: unexpectedCall,
  list: unexpectedCall,
  detail: unexpectedCall,
  updateName: unexpectedCall,
  unarchive: unexpectedCall,
  archive: unexpectedCall,
  content: unexpectedCall,
};

const unusedEntitiesService: EntitiesServiceContract = {
  preview: unexpectedCall,
  create: unexpectedCall,
  list: unexpectedCall,
  update: unexpectedCall,
  images: unexpectedCall,
  setImage: unexpectedCall,
  removeImage: unexpectedCall,
  unarchive: unexpectedCall,
  archive: unexpectedCall,
};

const unusedPagesService: KnowledgePagesServiceContract = {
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

async function withMcpClient<T>({
  actor = principal,
  assetsService = unusedAssetsService,
  entitiesService = unusedEntitiesService,
  retrievalService = unusedHypermediaRetrievalService,
  collectionsService = unusedCollectionsService,
  pagesService = unusedPagesService,
  profilesService = unusedKnowledgeProfilesService,
  recordsService = unusedMcpRecordsService,
  run,
}: {
  actor?: McpClientAuthorizationPrincipal;
  assetsService?: AssetsServiceContract;
  entitiesService?: EntitiesServiceContract;
  retrievalService?: Pick<HypermediaRetrievalServiceContract, 'search'>;
  collectionsService?: CollectionsServiceContract;
  pagesService?: KnowledgePagesServiceContract;
  profilesService?: KnowledgeProfilesServiceContract;
  recordsService?: Pick<RecordResourcesServiceContract, 'findResource'>;
  run: (client: Client) => Promise<T>;
}): Promise<T> {
  const server = createContextUseMcpServer({
    registerMcpApp,
    instanceOrigin: 'https://context-use.example',
    recordsService,
    principal: actor,
    assetsService,
    entitiesService,
    retrievalService,
    collectionsService,
    pagesService,
    profilesService,
    transferCapabilities: unusedAssetTransferCapabilities,
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'context-use-test', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  try {
    return await run(client);
  } finally {
    await client.close();
    await server.close();
  }
}

function errorCode(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  const structured = result.structuredContent;
  return structured && typeof structured === 'object' && 'error' in structured
    ? (structured.error as { code?: unknown }).code
    : undefined;
}

async function readHypermediaCurationGuideVersion(client: Client): Promise<string> {
  const result = await client.callTool({ name: 'read_hypermedia_curation_guide' });
  if (result.isError) {
    throw new Error(JSON.stringify(result));
  }
  return (result.structuredContent as { guide_version: string }).guide_version;
}

test('MCP publishes typed tools with accurate safety annotations and no private coordinates', async () => {
  await withMcpClient({
    run: async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name)).toEqual([
        'create_asset_upload',
        'list_assets',
        'read_asset',
        'update_asset',
        'archive_asset',
        'create_entity',
        'list_entities',
        'read_entity',
        'update_entity',
        'archive_entity',
        'search_hypermedia',
        'create_collection',
        'update_collection',
        'list_collections',
        'read_collection',
        'query_collection',
        'update_resource_collections',
        'read_hypermedia_curation_guide',
        'create_knowledge_page',
        'list_knowledge_pages',
        'read_knowledge_page',
        'update_knowledge_page',
        'save_knowledge_page_draft',
        'archive_knowledge_page',
        'show_resource',
        'read_record',
      ]);
      expect(tools.find(({ name }) => name === 'read_entity')?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
      expect(tools.find(({ name }) => name === 'create_entity')?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: false,
      });
      for (const create of ['create_knowledge_page', 'create_entity', 'create_asset_upload']) {
        const description = tools.find(({ name }) => name === create)?.description;
        expect(description).toContain('search_hypermedia');
        expect(description).not.toContain('list_collections');
        expect(description).toContain('update_resource_collections');
      }
      const createCollection = tools.find(({ name }) => name === 'create_collection');
      expect(
        tools.find(({ name }) => name === 'list_collections')?.inputSchema.properties,
      ).not.toHaveProperty('search');
      expect(createCollection?.description).toContain('only when the user explicitly requests');
      expect(createCollection?.inputSchema.required).toContain('description');
      expect(tools.find(({ name }) => name === 'create_entity')?.inputSchema).toMatchObject({
        properties: {
          isSelf: { type: 'boolean' },
          imageAssetAddress: { pattern: expect.any(String) },
        },
      });
      const updateEntityTool = tools.find(({ name }) => name === 'update_entity');
      const updateEntityInput = updateEntityTool?.inputSchema;
      expect(updateEntityTool?.description).toMatch(
        /imageAssetAddress.*omit.*preserve.*null.*clear.*value.*replace/,
      );
      expect(updateEntityInput).toMatchObject({
        properties: {
          imageAssetAddress: { description: expect.stringContaining('omit it to preserve') },
        },
      });
      expect(
        Array.isArray(updateEntityInput?.required) &&
          updateEntityInput.required.includes('imageAssetAddress'),
      ).toBe(false);
      for (const mediaType of EMBEDDABLE_ASSET_MEDIA_TYPES) {
        expect(updateEntityTool?.description).toContain(mediaType);
      }
      expect(tools.find(({ name }) => name === 'archive_entity')?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: true,
      });
      expect(tools.find(({ name }) => name === 'search_hypermedia')).toMatchObject({
        annotations: { readOnlyHint: true, destructiveHint: false },
        inputSchema: {
          properties: {
            query: { type: 'string' },
            resourceTypes: { type: 'array' },
            limit: { maximum: 50, minimum: 1 },
            interval: { enum: ['with', 'without'] },
            time: { type: 'string', minLength: 1, maxLength: 23 },
            assetKind: { const: 'entity_image' },
          },
        },
      });
      expect(JSON.stringify(tools.find(({ name }) => name === 'search_hypermedia'))).not.toContain(
        'cursor',
      );
      const searchInput = tools.find(({ name }) => name === 'search_hypermedia')!.inputSchema;
      expect(searchInput.required).toContain('query');
      const searchFields = searchInput.properties as Record<
        string,
        { description?: string; properties?: Record<string, { description?: string }> }
      >;
      for (const field of [
        ...Object.values(searchFields),
        ...Object.values(searchFields.recordFilter!.properties!),
      ]) {
        expect(field.description?.trim().length).toBeGreaterThan(0);
      }
      expect(tools.find(({ name }) => name === 'read_entity')?.inputSchema).toMatchObject({
        properties: { address: { pattern: expect.any(String) } },
      });
      expect(tools.find(({ name }) => name === 'read_knowledge_page')?.inputSchema).toMatchObject({
        properties: { address: { pattern: expect.any(String) } },
      });
      expect(tools.find(({ name }) => name === 'read_knowledge_page')?.outputSchema).toMatchObject({
        properties: {
          readableId: { pattern: expect.any(String) },
          temporalCoverage: {},
        },
      });
      const createPageInput = tools.find(
        ({ name }) => name === 'create_knowledge_page',
      )?.inputSchema;
      expect(createPageInput).toMatchObject({
        properties: { temporalCoverage: { description: expect.stringContaining('asserted') } },
      });
      expect(
        Array.isArray(createPageInput?.required) &&
          createPageInput.required.includes('temporalCoverage'),
      ).toBe(false);
      const updatePageTool = tools.find(({ name }) => name === 'update_knowledge_page');
      expect(updatePageTool?.inputSchema.properties).not.toHaveProperty('expectedRevisionNumber');
      expect(updatePageTool?.inputSchema.properties).not.toHaveProperty('markdown');
      expect(updatePageTool?.inputSchema.properties).toHaveProperty('edits');
      expect(updatePageTool?.description).toContain(
        'Updating a public page requires explicit user confirmation',
      );
      expect(updatePageTool?.description).toContain(
        'Prefer creating a new private page unless the user explicitly wants to modify the public page',
      );
      const updatePageInput = updatePageTool?.inputSchema;
      expect(updatePageTool?.description).toMatch(
        /temporalCoverage.*omit.*preserve.*null.*clear.*value.*replace/,
      );
      expect(updatePageInput).toMatchObject({
        properties: {
          temporalCoverage: { description: expect.stringContaining('omit it to preserve') },
        },
      });
      expect(
        Array.isArray(updatePageInput?.required) &&
          updatePageInput.required.includes('temporalCoverage'),
      ).toBe(false);
      expect(tools.find(({ name }) => name === 'read_hypermedia_curation_guide')).toMatchObject({
        annotations: { readOnlyHint: true, destructiveHint: false },
        inputSchema: { properties: {} },
        outputSchema: {
          properties: {
            guide: { type: 'string' },
            guide_version: { maxLength: 22, minLength: 22 },
          },
        },
      });
      expect(tools.find(({ name }) => name === 'read_asset')?.inputSchema).toMatchObject({
        properties: {
          address: { pattern: expect.any(String) },
          includePreview: { type: 'boolean' },
        },
      });
      expect(
        tools.find(({ name }) => name === 'create_asset_upload')?.inputSchema,
      ).not.toHaveProperty('properties.file');
      const assetToolDescriptions = tools
        .filter(({ name }) => name.includes('asset'))
        .map(({ description }) => description)
        .join(' ');
      expect(assetToolDescriptions).toContain('immutable');
      expect(assetToolDescriptions).toContain('meaningful name');
      expect(assetToolDescriptions).toContain('identity, location, intent, or chronology');
      expect(JSON.stringify(tools)).not.toContain('storageKey');
      expect(JSON.stringify(tools)).not.toContain('uuid');
      expect(JSON.stringify(tools)).not.toContain('publishedAt');
      expect(JSON.stringify(tools)).not.toContain('publicId');

      const gatedTools = new Set([
        'create_knowledge_page',
        'update_knowledge_page',
        'save_knowledge_page_draft',
        'archive_knowledge_page',
      ]);
      for (const tool of tools) {
        const properties = tool.inputSchema.properties as Record<string, unknown>;
        if (gatedTools.has(tool.name)) {
          expect(properties).toHaveProperty('guide_version');
          expect(tool.inputSchema.required).not.toContain('guide_version');
        } else {
          expect(properties).not.toHaveProperty('guide_version');
        }
      }
    },
  });
});

test('only show_resource exposes the self-contained MCP app without owner data in the resource', async () => {
  await withMcpClient({
    run: async (client) => {
      const { tools } = await client.listTools();
      const { resources } = await client.listResources();
      const uri = resources[0]!.uri;
      expect(uri).toMatch(/^ui:\/\/context-use\/workspace-[a-f0-9]{64}\.html$/);
      const appTools = tools.filter(
        (tool) => tool._meta?.ui || tool._meta?.[RESOURCE_URI_META_KEY],
      );
      expect(appTools).toMatchObject([
        { name: 'save_knowledge_page_draft', _meta: { ui: { visibility: ['app'] } } },
        {
          name: 'show_resource',
          _meta: { ui: { resourceUri: uri }, [RESOURCE_URI_META_KEY]: uri },
        },
      ]);
      for (const address of [
        'context-use://collection/projects',
        'context-use://record/meeting',
        'context-use://page/notes#summary',
        'context-use://entity/steve-jobs',
        'context-use://asset/original-ipod-photo',
      ]) {
        const result = await client.callTool({ name: 'show_resource', arguments: { address } });
        expect(result.isError).not.toBe(true);
        expect(result._meta).toEqual({ address });
        expect(result.structuredContent).toBeUndefined();
      }
      expect(resources).toMatchObject([
        {
          uri,
          mimeType: 'text/html;profile=mcp-app',
          _meta: {
            ui: {
              csp: {
                connectDomains: ['https://context-use.example'],
                resourceDomains: ['https://context-use.example'],
              },
            },
          },
        },
      ]);
      const resource = await client.readResource({ uri });
      const content = resource.contents[0]!;
      expect(content.mimeType).toBe('text/html;profile=mcp-app');
      expect('text' in content).toBe(true);
      if (!('text' in content)) {
        throw new Error('Expected HTML resource');
      }
      expect(content.text).toContain('<!doctype html>');
      expect(content.text).not.toMatch(/<script[^>]+src=/);
      expect(content.text).not.toContain(INTERNAL_PAGE_ID);
      expect(content.text).not.toContain(principal.ownerId);
      expect(content.text).not.toContain(page.markdown);
    },
  });
});

test('page discovery returns owner-scoped matches to the agent', async () => {
  await withMcpClient({
    retrievalService: {
      search: (input) => {
        expect(input).toMatchObject({
          ownerId: principal.ownerId,
          query: 'notes',
          resourceTypes: ['knowledge_page'],
          limit: 10,
        });
        return Promise.resolve({
          results: [{ resourceType: 'knowledge_page', knowledgePage: page, matchExcerpt: null }],
          totalMatches: 1,
          truncated: false,
        });
      },
    },
    run: async (client) => {
      const result = await client.callTool({
        name: 'search_hypermedia',
        arguments: { query: 'notes', resourceTypes: ['knowledge_page'], limit: 10 },
      });
      expect(result._meta?.search).toBeUndefined();
      expect(result.structuredContent).toMatchObject({
        results: [{ address: `context-use://page/${page.readableId}` }],
      });
    },
  });
});

test('search_hypermedia returns compact typed previews and canonical dereference addresses', async () => {
  const retrievalService: Pick<HypermediaRetrievalServiceContract, 'search'> = {
    search: (input) => {
      expect(input).toMatchObject({
        ownerId: principal.ownerId,
        query: 'Luca Tidepool',
        resourceTypes: ['entity', 'knowledge_page'],
        limit: 2,
        filters: {
          entity: { type: undefined },
          knowledgePage: { interval: undefined, temporalBounds: undefined },
          asset: { kind: undefined },
          record: undefined,
        },
      });
      return Promise.resolve({
        results: [
          { resourceType: 'entity' as const, entity, matchExcerpt: null },
          {
            resourceType: 'knowledge_page' as const,
            knowledgePage: page,
            matchExcerpt: 'Luca became involved with Tidepool.',
          },
        ],
        totalMatches: 4,
        truncated: true,
      });
    },
  };

  await withMcpClient({
    retrievalService,
    run: async (client) => {
      const result = await client.callTool({
        name: 'search_hypermedia',
        arguments: {
          query: 'Luca Tidepool',
          resourceTypes: ['entity', 'knowledge_page'],
          limit: 2,
        },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toEqual({
        results: [
          {
            resourceType: 'entity',
            publication: { isPublic: false },
            address: 'context-use://entity/luca-bianchi',
            readableId: 'luca-bianchi',
            name: 'Luca Bianchi',
            description: 'Researcher and collaborator',
            entityType: null,
            matchExcerpt: null,
          },
          {
            resourceType: 'knowledge_page',
            publication: { isPublic: false, publishedRevisionNumber: null },
            address: 'context-use://page/growth-playbook',
            readableId: 'growth-playbook',
            title: 'Growth playbook',
            excerpt: 'Run the feedback loop.',
            temporalCoverage: '2025-03/..',
            matchExcerpt: 'Luca became involved with Tidepool.',
          },
        ],
        truncated: true,
      });
      expectNoInternalResourceIds(result.structuredContent);
      expect(JSON.stringify(result.structuredContent)).not.toContain(INTERNAL_ENTITY_ID);
      expect(JSON.stringify(result.structuredContent)).not.toContain(INTERNAL_PAGE_ID);
    },
  });
});

test('MCP search maps page-time, asset and record filters to the shared pipeline', async () => {
  await withMcpClient({
    retrievalService: {
      search: (input) => {
        expect(input).toMatchObject({
          ownerId: principal.ownerId,
          query: 'project',
          resourceTypes: ['knowledge_page', 'asset', 'record'],
          limit: 7,
          filters: {
            visibility: 'private',
            entity: { type: undefined },
            knowledgePage: { interval: 'with', temporalBounds: temporalBoundsFrom('2026') },
            asset: { kind: 'entity_image' },
            record: { provider: 'granola', kind: 'meeting' },
          },
        });
        return Promise.resolve({ results: [], totalMatches: 0, truncated: false });
      },
    },
    run: async (client) => {
      const result = await client.callTool({
        name: 'search_hypermedia',
        arguments: {
          visibility: 'private',
          query: 'project',
          resourceTypes: ['knowledge_page', 'asset', 'record'],
          limit: 7,
          interval: 'with',
          time: '2026',
          assetKind: 'entity_image',
          recordFilter: { provider: ' granola ', kind: ' meeting ' },
        },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toEqual({ results: [], truncated: false });
    },
  });
});

test.each([
  { interval: 'without', time: undefined },
  { interval: undefined, time: '2026-09' },
  { interval: 'with', time: '2026-01/2026-03' },
  { interval: 'with', time: '2026/..' },
] as const)('MCP search accepts page-time narrowing %j', async ({ interval, time }) => {
  await withMcpClient({
    retrievalService: {
      search: (input) => {
        expect(input.filters?.knowledgePage).toEqual({
          interval,
          temporalBounds: time ? temporalBoundsFrom(time) : undefined,
        });
        return Promise.resolve({ results: [], totalMatches: 0, truncated: false });
      },
    },
    run: async (client) => {
      const result = await client.callTool({
        name: 'search_hypermedia',
        arguments: { query: 'project', resourceTypes: ['knowledge_page'], interval, time },
      });
      expect(result.isError).not.toBe(true);
    },
  });
});

test('MCP search rejects invalid filters before reaching retrieval', async () => {
  let retrievalCalls = 0;
  await withMcpClient({
    retrievalService: {
      search: () => {
        retrievalCalls += 1;
        return Promise.resolve({ results: [], totalMatches: 0, truncated: false });
      },
    },
    run: async (client) => {
      for (const args of [{}, { query: '' }, { query: '   ' }]) {
        expect(
          (await client.callTool({ name: 'search_hypermedia', arguments: args })).isError,
        ).toBe(true);
      }
      for (const filters of [
        { interval: 'all' },
        { assetKind: 'image' },
        { visibility: 'published' },
        { visibility: ['public', 'private'] },
        { time: '' },
        { time: '2026-01-01/2026-12-31-extra' },
        { limit: 2.5 },
      ]) {
        const result = await client.callTool({
          name: 'search_hypermedia',
          arguments: { query: 'project', ...filters },
        });
        expect(result.isError).toBe(true);
      }
      for (const time of ['invalid', '2026-02-30', '2026-03/2026-01']) {
        const result = await client.callTool({
          name: 'search_hypermedia',
          arguments: { query: 'project', time },
        });
        expect(result.isError).toBe(true);
        expect(errorCode(result)).toBe('invalid_temporal_coverage');
      }
    },
  });
  expect(retrievalCalls).toBe(0);
});

test('the concise guide is deterministic and names only available retrieval tools', async () => {
  await withMcpClient({
    run: async (client) => {
      const { tools } = await client.listTools();
      const result = await client.callTool({ name: 'read_hypermedia_curation_guide' });
      expect(result.isError).not.toBe(true);
      const { guide, guide_version } = result.structuredContent as {
        guide: string;
        guide_version: string;
      };
      expect(guide_version).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(guide.split(/\s+/).length).toBeLessThanOrEqual(MAX_HYPERMEDIA_CURATION_GUIDE_WORDS);

      const availableToolNames = new Set(tools.map(({ name }) => name));
      const guideToolNames = [...guide.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].flatMap((match) =>
        match[1] ? [match[1]] : [],
      );
      expect(guideToolNames).toContain('search_hypermedia');
      expect(guideToolNames).not.toContain('list_collections');
      expect(guideToolNames).toContain('update_resource_collections');
      expect(guideToolNames.every((toolName) => availableToolNames.has(toolName))).toBe(true);
    },
  });
});

test('record search previews have exact owner-scoped read paths without imported bodies or delivery internals', async () => {
  const record = {
    publicId: null,
    publishedAt: null,
    readableId: 'calendar-meeting-42',
    title: 'Planning meeting',
    sourceCreatedAt: null,
    sourceUpdatedAt: null,
    sourceOccurredAt: '2026-10-01T08:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
    source: { provider: 'calendar', kind: 'meeting', id: 'meeting-42', url: null },
  };
  const markdown = '# Planning meeting\n\nEvidence that must not be included in search previews.';
  await withMcpClient({
    retrievalService: {
      search: (input) => {
        expect(input.ownerId).toBe(principal.ownerId);
        expect(input.resourceTypes).toEqual(['record']);
        expect(input.filters).toEqual({
          entity: { type: undefined },
          knowledgePage: { interval: undefined, temporalBounds: undefined },
          asset: { kind: undefined },
          record: { provider: 'calendar', kind: 'meeting' },
        });
        return Promise.resolve({
          results: [
            {
              resourceType: 'record',
              record,
              matchExcerpt: 'Meeting with Samantha.',
            },
          ],
          totalMatches: 1,
          truncated: false,
        });
      },
    },
    recordsService: {
      findResource: (input) => {
        expect(input.ownerId).toBe(principal.ownerId);
        return Promise.resolve(
          input.readableId === record.readableId
            ? {
                ...record,
                body: markdown,
                backlinks: [page],
                collections: null,
                collectionDefinitions: [],
              }
            : null,
        );
      },
    },
    run: async (client) => {
      const found = await client.callTool({
        name: 'search_hypermedia',
        arguments: {
          query: 'meeting',
          resourceTypes: ['record'],
          recordFilter: { provider: 'calendar', kind: 'meeting' },
        },
      });
      expect(found.isError).not.toBe(true);
      expect(found.structuredContent).toEqual({
        results: [
          {
            resourceType: 'record',
            address: 'context-use://record/calendar-meeting-42',
            publication: { isPublic: false },
            readableId: record.readableId,
            title: record.title,
            sourceCreatedAt: null,
            sourceUpdatedAt: null,
            sourceOccurredAt: record.sourceOccurredAt,
            matchExcerpt: 'Meeting with Samantha.',
            source: record.source,
          },
        ],
        truncated: false,
      });
      expectNoInternalResourceIds(found.structuredContent);
      expect(JSON.stringify(found.structuredContent)).not.toContain(markdown);
      expect(JSON.stringify(found.structuredContent)).not.toContain('private-');
      for (const recordFilter of [{ provider: ' ' }, { unsupported: 'value' }]) {
        const invalid = await client.callTool({
          name: 'search_hypermedia',
          arguments: { query: 'meeting', recordFilter },
        });
        expect(invalid.isError).toBe(true);
      }
      const read = await client.callTool({
        name: 'read_record',
        arguments: { address: 'context-use://record/calendar-meeting-42' },
      });
      expect(read.isError).not.toBe(true);
      expect(read.structuredContent).toMatchObject({
        body: markdown,
        sourceOccurredAt: record.sourceOccurredAt,
        source: { provider: 'calendar' },
        backlinks: [{ address: 'context-use://page/growth-playbook', readableId: page.readableId }],
      });
      const missing = await client.callTool({
        name: 'read_record',
        arguments: { address: 'context-use://record/not-found' },
      });
      expect(errorCode(missing)).toBe('not_found');
      const wrongType = await client.callTool({
        name: 'read_record',
        arguments: { address: 'context-use://entity/calendar-meeting-42' },
      });
      expect(wrongType.isError).toBe(true);
      const { tools } = await client.listTools();
      expect(tools.find(({ name }) => name === 'read_record')?.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
    },
  });
});

test('page mutations require a current guide version without transport state or version leakage', async () => {
  let currentGuideVersion = '';
  await withMcpClient({
    run: async (client) => {
      currentGuideVersion = await readHypermediaCurationGuideVersion(client);
    },
  });

  const mutationCalls: string[] = [];
  const pagesService: KnowledgePagesServiceContract = {
    ...unusedPagesService,
    create: () => {
      mutationCalls.push('create_knowledge_page');
      return Promise.resolve({ state: 'saved', page });
    },
    update: () => {
      mutationCalls.push('update_knowledge_page');
      return Promise.resolve({ state: 'saved', page });
    },
    archive: () => {
      mutationCalls.push('archive_knowledge_page');
      return Promise.resolve({ state: 'archived' });
    },
  };
  const staleGuideVersion = `${currentGuideVersion.startsWith('A') ? 'B' : 'A'}${currentGuideVersion.slice(1)}`;
  const mutations = [
    {
      name: 'create_knowledge_page',
      arguments: { changeMessage: 'Updated test context', markdown: page.markdown },
    },
    {
      name: 'update_knowledge_page',
      arguments: {
        changeMessage: 'Updated test context',
        address: 'context-use://page/growth-playbook',
        edits: [{ oldText: 'feedback', newText: 'review' }],
      },
    },
    {
      name: 'archive_knowledge_page',
      arguments: {
        changeMessage: 'Updated test context',
        address: 'context-use://page/growth-playbook',
      },
    },
  ];

  await withMcpClient({
    pagesService,
    run: async (client) => {
      for (const mutation of mutations) {
        for (const guide_version of [undefined, staleGuideVersion]) {
          const result = await client.callTool({
            name: mutation.name,
            arguments: {
              ...mutation.arguments,
              ...(guide_version ? { guide_version } : {}),
            },
          });
          expect(result.isError).not.toBe(true);
          expect(result.structuredContent).toEqual({
            status: 'action_required',
            code: 'hypermedia_curation_guide_required',
            message:
              'Call read_hypermedia_curation_guide, then retry this tool with the returned guide_version.',
          });
          expect(JSON.stringify(result)).not.toContain(currentGuideVersion);
        }

        const result = await client.callTool({
          name: mutation.name,
          arguments: { ...mutation.arguments, guide_version: currentGuideVersion },
        });
        expect(result.isError).not.toBe(true);
        expect(result.structuredContent).not.toHaveProperty('guide_version');
      }
    },
  });
  expect(mutationCalls).toEqual(mutations.map(({ name }) => name));
});

test('successful create and update tools return only newly needed coordinates and revision state', async () => {
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    create: () => Promise.resolve({ state: 'created', entity }),
    update: () => Promise.resolve(entity),
  };
  const pagesService: KnowledgePagesServiceContract = {
    ...unusedPagesService,
    create: () => Promise.resolve({ state: 'saved', page }),
    update: () => Promise.resolve({ state: 'saved', page }),
  };

  await withMcpClient({
    entitiesService,
    pagesService,
    run: async (client) => {
      const createdEntity = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
        },
      });
      expect(createdEntity.structuredContent).toEqual({
        address: 'context-use://entity/luca-bianchi',
      });

      const updatedEntity = await client.callTool({
        name: 'update_entity',
        arguments: {
          changeMessage: 'Updated test context',
          address: 'context-use://entity/luca-bianchi',
          name: entity.name,
          description: entity.description,
        },
      });
      expect(updatedEntity.structuredContent).toEqual({});

      const guide_version = await readHypermediaCurationGuideVersion(client);
      const createdPage = await client.callTool({
        name: 'create_knowledge_page',
        arguments: {
          changeMessage: 'Updated test context',
          guide_version,
          markdown: page.markdown,
        },
      });
      expect(createdPage.structuredContent).toEqual({
        address: 'context-use://page/growth-playbook',
        revisionNumber: 2,
      });

      const updatedPage = await client.callTool({
        name: 'update_knowledge_page',
        arguments: {
          changeMessage: 'Updated test context',
          address: 'context-use://page/growth-playbook',
          edits: [{ oldText: 'feedback', newText: 'review' }],
          guide_version,
        },
      });
      expect(updatedPage.structuredContent).toEqual({ revisionNumber: 2 });
      for (const result of [createdPage, updatedPage]) {
        expect(result._meta).toMatchObject({
          page: {
            address: 'context-use://page/growth-playbook',
            markdown: page.markdown,
            revisionNumber: 2,
          },
        });
        expectNoInternalResourceIds(result._meta);
        expect(JSON.stringify(result.content)).not.toContain(page.markdown);
      }
    },
  });
});

test('entity mutations assign, preserve, replace, and remove images by canonical asset address', async () => {
  const assignedImages: Array<{
    ownerId: string;
    readableId: string;
    assetReadableId: string;
  }> = [];
  const removedImages: Array<{ ownerId: string; readableId: string }> = [];
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    create: () => Promise.resolve({ state: 'created', entity }),
    update: () => Promise.resolve(entity),
    setImage: (input) => {
      assignedImages.push(input);
      return Promise.resolve({ state: 'updated', entity });
    },
    removeImage: (input) => {
      removedImages.push(input);
      return Promise.resolve(entity);
    },
  };

  await withMcpClient({
    entitiesService,
    run: async (client) => {
      const created = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
          imageAssetAddress: 'context-use://asset/luca-portrait',
        },
      });
      expect(created.isError).not.toBe(true);

      const baseUpdate = {
        changeMessage: 'Updated test context',
        address: 'context-use://entity/luca-bianchi',
        name: entity.name,
        description: entity.description,
      };
      const preserved = await client.callTool({ name: 'update_entity', arguments: baseUpdate });
      expect(preserved.isError).not.toBe(true);

      const replaced = await client.callTool({
        name: 'update_entity',
        arguments: {
          ...baseUpdate,
          imageAssetAddress: 'context-use://asset/new-luca-portrait',
        },
      });
      expect(replaced.isError).not.toBe(true);

      const removed = await client.callTool({
        name: 'update_entity',
        arguments: {
          ...baseUpdate,
          imageAssetAddress: null,
        },
      });
      expect(removed.isError).not.toBe(true);
    },
  });

  expect(assignedImages).toMatchObject([
    {
      ownerId: principal.ownerId,
      readableId: entity.readableId,
      assetReadableId: 'luca-portrait',
    },
    {
      ownerId: principal.ownerId,
      readableId: entity.readableId,
      assetReadableId: 'new-luca-portrait',
    },
  ]);
  expect(removedImages).toMatchObject([
    { ownerId: principal.ownerId, readableId: entity.readableId },
  ]);
});

test('entity image assignment exposes recoverable MCP errors from the service rules', async () => {
  const states = ['not_found', 'invalid_asset_type', 'image_in_use', 'image_not_public'] as const;

  for (const state of states) {
    let updateCalls = 0;
    const entitiesService: EntitiesServiceContract = {
      ...unusedEntitiesService,
      create: () => Promise.resolve({ state: 'created', entity }),
      update: () => {
        updateCalls += 1;
        return Promise.resolve(entity);
      },
      setImage: () => Promise.resolve({ state }),
    };

    await withMcpClient({
      entitiesService,
      run: async (client) => {
        const created = await client.callTool({
          name: 'create_entity',
          arguments: {
            changeMessage: 'Updated test context',
            name: entity.name,
            description: entity.description,
            imageAssetAddress: 'context-use://asset/luca-portrait',
          },
        });
        expect(errorCode(created)).toBe(state);
        expect(created.structuredContent).toEqual({
          error: expect.objectContaining({
            code: state,
            createdEntityAddress: 'context-use://entity/luca-bianchi',
          }),
        });

        const updated = await client.callTool({
          name: 'update_entity',
          arguments: {
            changeMessage: 'Updated test context',
            address: 'context-use://entity/luca-bianchi',
            name: entity.name,
            description: entity.description,
            imageAssetAddress: 'context-use://asset/luca-portrait',
          },
        });
        expect(errorCode(updated)).toBe(state);
      },
    });
    expect(updateCalls).toBe(0);
  }
});

test('MCP lists are owner-scoped, bounded, cursor-paginated, and reject invalid cursors', async () => {
  const offsets: number[] = [];
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    list: ({ ownerId, limit, offset }) => {
      expect(ownerId).toBe(principal.ownerId);
      expect(limit).toBe(1);
      offsets.push(offset);
      return Promise.resolve({
        items: [entity],
        total: 2,
        nextOffset: offset === 0 ? 1 : null,
      });
    },
  };

  await withMcpClient({
    entitiesService,
    run: async (client) => {
      const first = await client.callTool({ name: 'list_entities', arguments: { limit: 1 } });
      expect(first.isError).not.toBe(true);
      expectNoInternalResourceIds(first.structuredContent);
      const firstPage = first.structuredContent as {
        nextCursor: string;
        items: Array<{ address: string }>;
      };
      expect(firstPage.items[0]?.address).toBe('context-use://entity/luca-bianchi');
      expect(firstPage.nextCursor).not.toBe('1');

      const wrongList = await client.callTool({
        name: 'list_knowledge_pages',
        arguments: { limit: 1, cursor: firstPage.nextCursor },
      });
      expect(wrongList.isError).toBe(true);
      expect(errorCode(wrongList)).toBe('invalid_cursor');

      const second = await client.callTool({
        name: 'list_entities',
        arguments: { limit: 1, cursor: firstPage.nextCursor },
      });
      expect(second.isError).not.toBe(true);
      expect(offsets).toEqual([0, 1]);

      const invalid = await client.callTool({
        name: 'list_entities',
        arguments: { limit: 1, cursor: 'not-a-cursor' },
      });
      expect(invalid.isError).toBe(true);
      expect(errorCode(invalid)).toBe('invalid_cursor');

      const tampered = await client.callTool({
        name: 'list_entities',
        arguments: { limit: 1, cursor: `${firstPage.nextCursor}!` },
      });
      expect(tampered.isError).toBe(true);
      expect(errorCode(tampered)).toBe('invalid_cursor');
      expect(offsets).toEqual([0, 1]);
    },
  });
});

test('mention cursors continue the same entity and cannot be reused for another list', async () => {
  const mentioningEntity = 'context-use://entity/luca-bianchi';
  await withMcpClient({
    pagesService: {
      ...unusedPagesService,
      list: ({ entityReadableId, ownerId, limit, offset, order }) => {
        expect({ entityReadableId, ownerId, limit, order }).toEqual({
          entityReadableId: 'luca-bianchi',
          ownerId: principal.ownerId,
          limit: 1,
          order: 'timeline',
        });
        return Promise.resolve({ items: [page], total: 2, nextOffset: offset === 0 ? 1 : null });
      },
    },
    run: async (client) => {
      const name = 'list_knowledge_pages';
      const first = await client.callTool({ name, arguments: { mentioningEntity, limit: 1 } });
      const { nextCursor: cursor } = first.structuredContent as { nextCursor: string };
      expect(typeof cursor).toBe('string');
      const next = await client.callTool({
        name,
        arguments: { mentioningEntity, cursor, limit: 1 },
      });
      expect(next.structuredContent).toMatchObject({ total: 2, nextCursor: null });
      for (const args of [{ cursor }, { cursor, mentioningEntity: 'context-use://entity/other' }]) {
        expect(errorCode(await client.callTool({ name, arguments: args }))).toBe('invalid_cursor');
      }
    },
  });
});

test('exact typed reads preserve owner-scoped not-found indistinguishability', async () => {
  const owners: string[] = [];
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    preview: ({ ownerId }) => {
      owners.push(ownerId);
      return Promise.resolve(null);
    },
  };
  const pagesService: KnowledgePagesServiceContract = {
    ...unusedPagesService,
    detail: ({ ownerId }) => {
      owners.push(ownerId);
      return Promise.resolve(null);
    },
  };

  await withMcpClient({
    entitiesService,
    pagesService,
    run: async (client) => {
      const entityResult = await client.callTool({
        name: 'read_entity',
        arguments: { address: 'context-use://entity/private-entity' },
      });
      const pageResult = await client.callTool({
        name: 'read_knowledge_page',
        arguments: { address: 'context-use://page/private-page' },
      });
      expect(errorCode(entityResult)).toBe('not_found');
      expect(errorCode(pageResult)).toBe('not_found');
      expect(owners).toEqual([principal.ownerId, principal.ownerId]);

      const wrongType = await client.callTool({
        name: 'read_entity',
        arguments: { address: 'context-use://page/private-entity' },
      });
      expect(wrongType.isError).toBe(true);
      expect(owners).toEqual([principal.ownerId, principal.ownerId]);
    },
  });
});

test('MCP mutation outcomes retain duplicate retries and stale revision conflicts', async () => {
  const allowDuplicateValues: Array<boolean | undefined> = [];
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    create: (input) => {
      expect(input.ownerId).toBe(principal.ownerId);
      allowDuplicateValues.push(input.allowDuplicate);
      return Promise.resolve(
        input.allowDuplicate
          ? { state: 'created' as const, entity }
          : { state: 'name_conflict' as const },
      );
    },
  };
  const pagesService: KnowledgePagesServiceContract = {
    ...unusedPagesService,
    update: (input) => {
      expect(input.ownerId).toBe(principal.ownerId);
      expect(input.actor).toEqual({
        kind: 'mcp_client',
        clientAuthorizationId: principal.clientAuthorizationId,
        name: principal.clientAuthorizationName,
      });
      return Promise.resolve({ state: 'revision_conflict', currentRevisionNumber: 2 });
    },
  };

  await withMcpClient({
    entitiesService,
    pagesService,
    run: async (client) => {
      const conflict = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
        },
      });
      expect(errorCode(conflict)).toBe('entity_name_conflict');
      const retried = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
          allowDuplicate: true,
        },
      });
      expect(retried.isError).not.toBe(true);
      expectNoInternalResourceIds(retried.structuredContent);
      expect(allowDuplicateValues).toEqual([undefined, true]);

      const stale = await client.callTool({
        name: 'save_knowledge_page_draft',
        arguments: {
          changeMessage: 'Updated test context',
          address: 'context-use://page/growth-playbook',
          expectedRevisionNumber: 1,
          guide_version: await readHypermediaCurationGuideVersion(client),
          markdown: page.markdown,
          temporalCoverage: page.temporalCoverage,
        },
      });
      expect(stale.isError).toBe(true);
      expect(stale.structuredContent).toEqual({
        error: expect.objectContaining({
          code: 'revision_conflict',
          address: 'context-use://page/growth-playbook',
          currentRevisionNumber: 2,
        }),
      });
    },
  });
});

test('MCP creates the self entity once through the knowledge profile invariant', async () => {
  let createCalls = 0;
  let imageCalls = 0;
  const selfEntity = { ...entity, entityType: 'person' as const, isSelf: true };
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    setImage: (input) => {
      imageCalls += 1;
      expect(input).toMatchObject({
        ownerId: principal.ownerId,
        readableId: selfEntity.readableId,
        assetReadableId: 'luca-portrait',
      });
      return Promise.resolve({ state: 'updated', entity: selfEntity });
    },
  };
  const profilesService: KnowledgeProfilesServiceContract = {
    ...unusedKnowledgeProfilesService,
    create: (input) => {
      createCalls += 1;
      expect(input).toMatchObject({
        ownerId: principal.ownerId,
        name: entity.name,
        description: entity.description,
        change: {
          clientName: principal.clientAuthorizationName,
          message: 'Updated test context',
        },
      });
      return Promise.resolve(
        createCalls === 1
          ? { state: 'created' as const, profile: { selfEntity } }
          : { state: 'profile_exists' as const },
      );
    },
  };

  await withMcpClient({
    entitiesService,
    profilesService,
    run: async (client) => {
      const created = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
          isSelf: true,
          imageAssetAddress: 'context-use://asset/luca-portrait',
        },
      });
      expect(created.isError).not.toBe(true);
      expect(created.structuredContent).toEqual({
        address: 'context-use://entity/luca-bianchi',
      });
      expectNoInternalResourceIds(created.structuredContent);

      const duplicate = await client.callTool({
        name: 'create_entity',
        arguments: {
          changeMessage: 'Updated test context',
          name: entity.name,
          description: entity.description,
          isSelf: true,
        },
      });
      expect(errorCode(duplicate)).toBe('self_entity_exists');
      expect(createCalls).toBe(2);
      expect(imageCalls).toBe(1);
    },
  });
});

test('archive blockers expose public page coordinates and never trigger cascading mutations', async () => {
  let updateCalls = 0;
  const blocker: KnowledgePageReference = {
    page,
    fragment: 'feedback-loop',
  };
  const entitiesService: EntitiesServiceContract = {
    ...unusedEntitiesService,
    archive: () => Promise.resolve({ state: 'resource_in_use', blockers: [blocker] }),
    update: () => {
      updateCalls += 1;
      return Promise.resolve(entity);
    },
  };

  await withMcpClient({
    entitiesService,
    run: async (client) => {
      const result = await client.callTool({
        name: 'archive_entity',
        arguments: {
          changeMessage: 'Updated test context',
          address: 'context-use://entity/luca-bianchi',
        },
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toEqual({
        error: expect.objectContaining({
          code: 'resource_in_use',
          blockers: [
            expect.objectContaining({
              address: 'context-use://page/growth-playbook#feedback-loop',
            }),
          ],
        }),
      });
      expectNoInternalResourceIds(result.structuredContent);
      expect(updateCalls).toBe(0);
    },
  });
});

async function seedMcpAuthorization(database: SQL): Promise<void> {
  await database`
    insert into "auth_user"
      ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
    values
      (${OWNER_USER_ID}, 'Owner', ${OWNER_SYNTHETIC_EMAIL}, 1, ${NOW}, ${NOW})
  `;
  await database`
    insert into "auth_oauthClient"
      ("id", "clientId", "clientDiscoveryId", "name", "redirectUris")
    values ('oauth-row', 'oauth-client', 'cimd', 'Reported client', '[]')
  `;
  await database`
    insert into "mcp_client_authorization"
      ("id", "owner_id", "name", "oauth_client_id", "created_at", "updated_at")
    values
      (${INTERNAL_CLIENT_AUTHORIZATION_ID}, ${OWNER_USER_ID}, 'Research agent', 'oauth-client',
       ${NOW}, ${NOW})
  `;
}

test('MCP updates text and time coverage independently without revision input', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-page-text-edits-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    const pages = new KnowledgePagesRepository(database);
    const pagesService = new KnowledgePagesService({
      pages,
      storage: new LocalStorage(join(dataFolder, 'objects')),
    });
    const identity = { ownerId: OWNER_USER_ID, readableId: 'plans' };
    const markdown = '# Plans\n\nMonday\nObsolete\nFriday\n';
    await pagesService.create({
      ownerId: OWNER_USER_ID,
      actor: { kind: 'owner' },
      message: 'Draft plans',
      markdown,
      temporalCoverage: '2026',
    });
    await withMcpClient({
      actor: { ...principal, ownerId: OWNER_USER_ID },
      pagesService,
      run: async (client) => {
        const address = 'context-use://page/plans';
        const guide_version = await readHypermediaCurationGuideVersion(client);
        const update = (input: Record<string, unknown>) =>
          client.callTool({
            name: 'update_knowledge_page',
            arguments: { address, guide_version, changeMessage: 'Revise the schedule', ...input },
          });
        const edits = [
          { oldText: 'Monday', newText: 'Tuesday\nWednesday' },
          { oldText: 'Obsolete\n', newText: '' },
          { oldText: 'Friday', newText: 'Thursday\nFriday' },
        ];
        for (const invalid of [[], [{ oldText: '', newText: 'new' }], [{ oldText: 'Monday' }]]) {
          expect((await update({ edits: invalid })).isError).toBe(true);
        }
        expect((await update({ edits, markdown })).isError).toBe(true);
        expect((await update({ edits, expectedRevisionNumber: 1 })).isError).toBe(true);
        const ambiguous = await update({ edits: [edits[1], { oldText: 'day', newText: 'time' }] });
        expect(ambiguous.structuredContent).toMatchObject({
          error: { code: 'invalid_update', message: expect.stringContaining('surrounding text') },
        });
        expect(
          errorCode(await update({ edits: [...edits, { oldText: '# Plans', newText: '' }] })),
        ).toBe('invalid_markdown');
        const updated = await update({ edits });
        expect(updated.structuredContent).toEqual({ revisionNumber: 2 });
        expect((await update({ edits })).structuredContent).toMatchObject({
          error: { code: 'invalid_update', message: expect.stringContaining('Reread') },
        });
        const editedMarkdown = '# Plans\n\nTuesday\nWednesday\nThursday\nFriday\n';
        const raw = await client.callTool({ name: 'read_knowledge_page', arguments: { address } });
        expect(raw.structuredContent).toMatchObject({
          markdown: editedMarkdown,
          revisionNumber: 2,
          temporalCoverage: '2026',
        });
        expect(await pagesService.revision({ ...identity, revisionNumber: 1 })).toMatchObject({
          markdown,
        });

        const before = await pages.findForEdit(identity);
        expect(errorCode(await update({}))).toBe('invalid_update');
        expect(errorCode(await update({ temporalCoverage: '2026-02-30' }))).toBe(
          'invalid_temporal_coverage',
        );
        for (const { temporalCoverage, revisionNumber } of [
          { temporalCoverage: '2026-04', revisionNumber: 3 },
          { temporalCoverage: '2026-04', revisionNumber: 3 },
          { temporalCoverage: null, revisionNumber: 4 },
        ]) {
          const result = await update({ temporalCoverage });
          expect(result._meta).toMatchObject({
            page: {
              temporalCoverage,
              markdown: editedMarkdown,
              revisionNumber,
            },
          });
          expect((await pages.findForEdit(identity))?.yjsState).toEqual(before?.yjsState);
        }
      },
    });
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});

test('page writes reject oversized Markdown and preserve legacy pages until a compliant rewrite', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-page-write-limit-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    const pages = new KnowledgePagesRepository(database);
    const storageFolder = join(dataFolder, 'objects');
    const storage = new LocalStorage(storageFolder);
    const pagesService = new KnowledgePagesService({ pages, storage });
    const legacyMarkdown = `# Legacy account\n\n${'x'.repeat(MAX_KNOWLEDGE_PAGE_CHARACTERS)}`;
    const parsed = parseKnowledgePageMarkdown(legacyMarkdown);
    await storage.write('legacy.md', new Blob([legacyMarkdown]));
    expect(
      (
        await pages.create({
          ...parsed,
          pageId: Bun.randomUUIDv7(),
          revisionId: Bun.randomUUIDv7(),
          ownerId: OWNER_USER_ID,
          readableId: 'legacy-account',
          temporalCoverage: null,
          storageKey: 'legacy.md',
          contentHash: new Bun.CryptoHasher('sha256').update(legacyMarkdown).digest('hex'),
          sizeBytes: Buffer.byteLength(legacyMarkdown),
          yjsState: createPageDocument(legacyMarkdown),
          actor: { kind: 'owner' },
          message: 'Account predating the write limit',
          createdAt: NOW,
        })
      ).state,
    ).toBe('created');
    await database`update knowledge_page set yjs_state = null
      where owner_id = ${OWNER_USER_ID} and readable_id = 'legacy-account'`;
    const before = await pagesService.detail({
      ownerId: OWNER_USER_ID,
      readableId: 'legacy-account',
    });
    await withMcpClient({
      actor: { ...principal, ownerId: OWNER_USER_ID },
      pagesService,
      run: async (client) => {
        const guide_version = await readHypermediaCurationGuideVersion(client);
        const address = 'context-use://page/legacy-account';
        const read = await client.callTool({ name: 'read_knowledge_page', arguments: { address } });
        expect(read.isError).not.toBe(true);
        expect(read.structuredContent).toMatchObject({ markdown: legacyMarkdown });
        for (const name of ['create_knowledge_page', 'update_knowledge_page']) {
          const result = await client.callTool({
            name,
            arguments: {
              guide_version,
              changeMessage: 'Attempt an oversized revision',
              ...(name === 'update_knowledge_page'
                ? { address, edits: [{ oldText: 'Legacy', newText: 'Legacy notes' }] }
                : { markdown: legacyMarkdown }),
            },
          });
          expect(result.isError).toBe(true);
          expect(errorCode(result)).toBe('invalid_markdown');
          const message = (result.structuredContent as { error: { message: string } }).error
            .message;
          expect(message).toContain(`at most ${MAX_KNOWLEDGE_PAGE_CHARACTERS}`);
          expect(message).toContain('self-contained pages with meaningful subject titles');
          expect(message).toContain('not numbered parts or arbitrary chunks');
          expect(message).toContain('[Subject](context-use://page/subject-id)');
        }
        expect(
          await pagesService.detail({ ownerId: OWNER_USER_ID, readableId: 'legacy-account' }),
        ).toEqual(before);
        expect(await readdir(storageFolder, { recursive: true })).toEqual(['legacy.md']);
        expect((await pages.list({ ownerId: OWNER_USER_ID, limit: 10, offset: 0 })).total).toBe(1);

        const focusedPrefix = '# Focused subject\n\n';
        const created = await client.callTool({
          name: 'create_knowledge_page',
          arguments: {
            guide_version,
            changeMessage: 'Extract a focused subject',
            markdown:
              focusedPrefix + '😀'.repeat(MAX_KNOWLEDGE_PAGE_CHARACTERS - focusedPrefix.length),
          },
        });
        expect(created.isError).not.toBe(true);
        expect(created.structuredContent).toMatchObject({
          address: 'context-use://page/focused-subject',
        });
        const updated = await client.callTool({
          name: 'update_knowledge_page',
          arguments: {
            guide_version,
            address,
            changeMessage: 'Replace the legacy account with a connected overview',
            edits: [
              {
                oldText: legacyMarkdown,
                newText:
                  '# Legacy account\n\nSee the [focused subject](context-use://page/focused-subject).',
              },
            ],
          },
        });
        expect(updated.isError).not.toBe(true);
        expect(updated.structuredContent).toEqual({ revisionNumber: 2 });
        expect(
          await pagesService.revision({
            ownerId: OWNER_USER_ID,
            readableId: 'legacy-account',
            revisionNumber: 1,
          }),
        ).toMatchObject({ markdown: legacyMarkdown });
        const upgraded = await pages.findForEdit({
          ownerId: OWNER_USER_ID,
          readableId: 'legacy-account',
        });
        expect(upgraded?.yjsState).toBeInstanceOf(Uint8Array);
        const focused = await pagesService.detail({
          ownerId: OWNER_USER_ID,
          readableId: 'focused-subject',
        });
        expect(focused?.backlinks).toMatchObject([{ page: { readableId: 'legacy-account' } }]);
      },
    });
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});

test('knowledge page revisions durably snapshot the acting MCP client authorization name', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-mcp-tools-test-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    const pagesService = new KnowledgePagesService({
      pages: new KnowledgePagesRepository(database),
      storage: new LocalStorage(join(dataFolder, 'objects')),
    });
    const firstActor = { ...principal, ownerId: OWNER_USER_ID };
    let address = '';
    await withMcpClient({
      actor: firstActor,
      pagesService,
      run: async (client) => {
        const guide_version = await readHypermediaCurationGuideVersion(client);
        const created = await client.callTool({
          name: 'create_knowledge_page',
          arguments: {
            changeMessage: 'Updated test context',
            guide_version,
            markdown: '# MCP notes\n\nCreated by the research agent.',
            temporalCoverage: '2026-08',
          },
        });
        if (created.isError) {
          throw new Error(JSON.stringify(created));
        }
        expect(created.isError).not.toBe(true);
        address = (created.structuredContent as { address: string }).address;
      },
    });

    await database`
      update "mcp_client_authorization"
      set "name" = 'Renamed research agent', "updated_at" = ${NOW}
      where "id" = ${INTERNAL_CLIENT_AUTHORIZATION_ID} and "owner_id" = ${OWNER_USER_ID}
    `;
    await withMcpClient({
      actor: { ...firstActor, clientAuthorizationName: 'Renamed research agent' },
      pagesService,
      run: async (client) => {
        const guide_version = await readHypermediaCurationGuideVersion(client);
        const updated = await client.callTool({
          name: 'update_knowledge_page',
          arguments: {
            changeMessage: 'Updated test context',
            address,
            guide_version,
            edits: [
              {
                oldText: 'Created by the research agent.',
                newText: 'Updated by the renamed research agent.',
              },
            ],
          },
        });
        expect(updated.isError).not.toBe(true);
        expect(updated.structuredContent).toEqual({ revisionNumber: 2 });

        const current = await client.callTool({
          name: 'read_knowledge_page',
          arguments: { address },
        });
        expect(current.isError).not.toBe(true);
        expect(current.structuredContent).toEqual(
          expect.objectContaining({
            revisions: [
              expect.objectContaining({
                temporalCoverage: '2026-08',
                author: { kind: 'mcp_client', name: 'Renamed research agent' },
              }),
              expect.objectContaining({
                temporalCoverage: '2026-08',
                author: { kind: 'mcp_client', name: 'Research agent' },
              }),
            ],
          }),
        );
        expectNoInternalResourceIds(current.structuredContent);
      },
    });

    const rows = await database<
      Array<{
        authorKind: string;
        clientAuthorizationId: string | null;
        authorName: string | null;
      }>
    >`
      select revision."author_kind" as "authorKind",
        revision."author_mcp_client_authorization_id" as "clientAuthorizationId",
        revision."author_name" as "authorName"
      from "knowledge_page_revision" revision
      where revision."owner_id" = ${OWNER_USER_ID}
      order by revision."revision_number"
    `;
    expect(rows).toEqual([
      {
        authorKind: 'mcp_client',
        clientAuthorizationId: INTERNAL_CLIENT_AUTHORIZATION_ID,
        authorName: 'Research agent',
      },
      {
        authorKind: 'mcp_client',
        clientAuthorizationId: INTERNAL_CLIENT_AUTHORIZATION_ID,
        authorName: 'Renamed research agent',
      },
    ]);
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});

test('MCP exposes optional entity assignments and entity-only filters from the closed vocabulary', async () => {
  await withMcpClient({
    entitiesService: {
      ...unusedEntitiesService,
      create: (input) => {
        expect(input).toMatchObject({ ownerId: principal.ownerId, entityType: 'organization' });
        return Promise.resolve({
          state: 'created' as const,
          entity: { ...entity, entityType: 'organization' as const },
        });
      },
      update: (input) => {
        expect(input.ownerId).toBe(principal.ownerId);
        expect(input.entityType).toBeNull();
        return Promise.resolve({ ...entity, entityType: null });
      },
      list: (input) => {
        expect(input).toMatchObject({ ownerId: principal.ownerId, entityType: 'person' });
        return Promise.resolve({
          items: [{ ...entity, entityType: 'person' as const }],
          total: 1,
          nextOffset: null,
        });
      },
    },
    retrievalService: {
      search: (input) => {
        expect(input.filters?.entity).toEqual({ type: 'untyped' });
        return Promise.resolve({
          results: [
            {
              resourceType: 'entity' as const,
              entity: { ...entity, entityType: null },
              matchExcerpt: null,
            },
          ],
          totalMatches: 1,
          truncated: false,
        });
      },
    },
    run: async (client) => {
      expect(
        (
          await client.callTool({
            name: 'create_entity',
            arguments: {
              changeMessage: 'Updated test context',
              name: 'Restaurant',
              description: 'A restaurant business',
              entityType: 'organization',
            },
          })
        ).isError,
      ).not.toBe(true);
      expect(
        (
          await client.callTool({
            name: 'update_entity',
            arguments: {
              changeMessage: 'Updated test context',
              address: 'context-use://entity/luca-bianchi',
              name: entity.name,
              description: entity.description,
              entityType: null,
            },
          })
        ).isError,
      ).not.toBe(true);
      const list = await client.callTool({
        name: 'list_entities',
        arguments: { entityType: 'person' },
      });
      expect(list.structuredContent).toMatchObject({ items: [{ entityType: 'person' }] });
      const search = await client.callTool({
        name: 'search_hypermedia',
        arguments: { query: 'Luca', entityType: 'untyped' },
      });
      expect(search.structuredContent).toMatchObject({ results: [{ entityType: null }] });
      for (const entityType of ['event', 'company', 'all', 'untyped', ['person', 'location']]) {
        expect(
          (
            await client.callTool({
              name: 'create_entity',
              arguments: {
                changeMessage: 'Updated test context',
                name: 'Invalid',
                description: 'Invalid',
                entityType,
              },
            })
          ).isError,
        ).toBe(true);
      }
      expect(
        (await client.callTool({ name: 'list_entities', arguments: { entityType: 'event' } }))
          .isError,
      ).toBe(true);
      expect(
        (
          await client.callTool({
            name: 'search_hypermedia',
            arguments: { query: 'Luca', entityType: 'event' },
          })
        ).isError,
      ).toBe(true);
    },
  });
});

test('MCP resource mutations require a nonblank change message before calling a service', async () => {
  let writes = 0;
  await withMcpClient({
    entitiesService: {
      ...unusedEntitiesService,
      create: () => {
        writes += 1;
        return Promise.resolve({ state: 'created', entity });
      },
    },
    run: async (client) => {
      const { tools } = await client.listTools();
      for (const tool of tools.filter((tool) => tool.annotations?.readOnlyHint === false)) {
        expect(tool.inputSchema.required).toContain('changeMessage');
        expect(tool.inputSchema.properties?.changeMessage).toMatchObject({
          type: 'string',
          maxLength: MAX_CHANGE_MESSAGE_LENGTH,
          description: expect.stringContaining('For example:'),
        });
      }
      for (const changeMessage of [undefined, '', '   ']) {
        const result = await client.callTool({
          name: 'create_entity',
          arguments: { name: 'Acme', description: 'Research organization', changeMessage },
        });
        expect(result.isError).toBe(true);
      }
      expect(writes).toBe(0);
    },
  });
});

test('MCP archival reports published resources as errors for every resource group', async () => {
  await withMcpClient({
    entitiesService: {
      ...unusedEntitiesService,
      archive: async () => ({ state: 'resource_published' }),
    },
    pagesService: {
      ...unusedPagesService,
      archive: async () => ({ state: 'resource_published' }),
    },
    assetsService: {
      ...unusedAssetsService,
      archive: async () => ({ state: 'resource_published' }),
    },
    run: async (client) => {
      const guideVersion = await readHypermediaCurationGuideVersion(client);
      for (const [name, address] of [
        ['archive_entity', 'context-use://entity/luca-bianchi'],
        ['archive_knowledge_page', 'context-use://page/growth-playbook'],
        ['archive_asset', 'context-use://asset/portrait'],
      ] as const) {
        const result = await client.callTool({
          name,
          arguments: {
            address,
            changeMessage: 'Archive test resource',
            ...(name === 'archive_knowledge_page' ? { guide_version: guideVersion } : {}),
          },
        });
        expect(result.isError).toBe(true);
        expect(errorCode(result)).toBe('resource_published');
        expect(result.structuredContent).toEqual({
          error: {
            code: 'resource_published',
            message: 'The owner must unpublish this resource before it can be archived.',
          },
        });
      }
    },
  });
});

test('resource results carry current owner-scoped publication status through search, lists and nested reads', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-mcp-publications-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    await database`
      insert into "auth_user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      values ('foreign-owner', 'Other owner', 'other@example.invalid', 1, ${NOW}, ${NOW})
    `;
    const storage = new LocalStorage(join(dataFolder, 'objects'));
    const assets = new AssetsRepository(database);
    const pages = new KnowledgePagesRepository(database);
    const entitiesService = new EntitiesService({
      entities: new EntitiesRepository(database),
      assets,
    });
    const assetsService = new AssetsService({ assets, storage });
    const pagesService = new KnowledgePagesService({ pages, storage });
    const retrievalService = new HypermediaRetrievalService({
      retrieval: new HypermediaRetrievalRepository({ database, storage }),
    });
    const publications = new PublicationsRepository(database);
    const change = { clientName: null, message: 'Create publication test resources' };
    const markdown =
      '# Awareness page\n\n[Person](context-use://entity/awareness-person)\n\n[File](context-use://asset/awareness-file)';
    for (const ownerId of [OWNER_USER_ID, 'foreign-owner']) {
      expect(
        (
          await entitiesService.create({
            ownerId,
            change,
            name: 'Awareness person',
            description: 'A collaborator',
          })
        ).state,
      ).toBe('created');
      expect(
        (
          await assetsService.create({
            ownerId,
            change,
            name: 'Awareness file',
            file: new Blob(['Awareness attachment'], { type: 'text/plain' }),
          })
        ).state,
      ).toBe('created');
      expect(
        (
          await pagesService.create({
            ownerId,
            actor: { kind: 'owner' },
            message: change.message,
            markdown,
          })
        ).state,
      ).toBe('saved');
    }
    expect(
      (
        await pagesService.create({
          ownerId: OWNER_USER_ID,
          actor: { kind: 'owner' },
          message: change.message,
          markdown: '# Awareness overview\n\n[Details](context-use://page/awareness-page)',
        })
      ).state,
    ).toBe('saved');
    const resources = [
      {
        resourceType: 'asset',
        readableId: 'awareness-file',
        read: 'read_asset',
        list: 'list_assets',
      },
      {
        resourceType: 'entity',
        readableId: 'awareness-person',
        read: 'read_entity',
        list: 'list_entities',
      },
      {
        resourceType: 'page',
        readableId: 'awareness-page',
        read: 'read_knowledge_page',
        list: 'list_knowledge_pages',
      },
    ] as const;
    async function transition({
      ownerId,
      action,
    }: {
      ownerId: string;
      action: 'publish' | 'unpublish';
    }) {
      // Dependencies publish first and withdraw last.
      for (const resource of action === 'publish' ? resources : [...resources].reverse()) {
        const request = {
          ownerId,
          resourceType: resource.resourceType,
          readableId: resource.readableId,
          action,
          revisionNumber: 1,
        };
        const preparation = await publications.prepare(request);
        if (!preparation) {
          throw new Error('Missing publication preparation');
        }
        expect(
          (
            await publications.execute({
              ...request,
              expectedState: preparation.expectedState,
              publishedAt: NOW,
            })
          ).state,
        ).toBe('changed');
      }
    }
    // Identical readable IDs in another account must not affect this owner's status.
    await transition({ ownerId: 'foreign-owner', action: 'publish' });
    await withMcpClient({
      actor: { ...principal, ownerId: OWNER_USER_ID },
      entitiesService,
      assetsService,
      pagesService,
      retrievalService,
      run: async (client) => {
        async function read(input: Parameters<Client['callTool']>[0]) {
          const result = await client.callTool(input);
          expect(result.isError).not.toBe(true);
          expectNoInternalResourceIds(result.structuredContent);
          expect(JSON.stringify(result)).not.toContain('publishedAt');
          expect(JSON.stringify(result)).not.toContain('publicId');
          return result.structuredContent as Record<string, unknown>;
        }
        async function assertStatus({
          isPublic,
          publishedRevisionNumber,
          revisionNumber,
        }: {
          isPublic: boolean;
          publishedRevisionNumber: number | null;
          revisionNumber: number;
        }) {
          const search = await read({
            name: 'search_hypermedia',
            arguments: { query: 'Awareness' },
          });
          for (const resource of resources) {
            const expected = {
              isPublic,
              ...(resource.resourceType === 'page' ? { publishedRevisionNumber } : {}),
            };
            const address = `context-use://${resource.resourceType}/${resource.readableId}`;
            const detail = await read({
              name: resource.read,
              arguments: { address, ownerId: 'foreign-owner' },
            });
            expect(detail.publication).toEqual(expected);
            const list = await read({ name: resource.list, arguments: {} });
            expect(list.items).toContainEqual(
              expect.objectContaining({ address, publication: expected }),
            );
            expect(search.results).toContainEqual(
              expect.objectContaining({ address, publication: expected }),
            );
            if (resource.resourceType === 'page') {
              expect(detail.revisionNumber).toBe(revisionNumber);
              const overview = await read({
                name: 'read_knowledge_page',
                arguments: { address: 'context-use://page/awareness-overview' },
              });
              expect(overview.references).toEqual([
                expect.objectContaining({
                  page: expect.objectContaining({ publication: expected }),
                }),
              ]);
              expect(
                await read({
                  name: 'list_knowledge_pages',
                  arguments: { mentioningEntity: 'context-use://entity/awareness-person' },
                }),
              ).toMatchObject({ items: [expect.objectContaining({ publication: expected })] });
              expect(
                await read({
                  name: 'read_asset',
                  arguments: { address: 'context-use://asset/awareness-file' },
                }),
              ).toMatchObject({
                usages: [
                  expect.objectContaining({
                    page: expect.objectContaining({ publication: expected }),
                  }),
                ],
              });
            } else if (resource.resourceType === 'entity') {
              expect(
                await read({
                  name: 'read_knowledge_page',
                  arguments: { address: 'context-use://page/awareness-page' },
                }),
              ).toMatchObject({ mentions: [expect.objectContaining({ publication: expected })] });
            }
          }
        }
        await assertStatus({
          isPublic: false,
          publishedRevisionNumber: null,
          revisionNumber: 1,
        });
        await transition({ ownerId: OWNER_USER_ID, action: 'publish' });
        expect(
          (
            await pagesService.update({
              ownerId: OWNER_USER_ID,
              actor: { kind: 'owner' },
              message: 'Draft a private revision',
              readableId: 'awareness-page',
              expectedRevisionNumber: 1,
              markdown: `${markdown}\n\nPrivate draft.`,
            })
          ).state,
        ).toBe('saved');
        await assertStatus({
          isPublic: true,
          publishedRevisionNumber: 1,
          revisionNumber: 2,
        });
        await transition({ ownerId: OWNER_USER_ID, action: 'unpublish' });
        await assertStatus({
          isPublic: false,
          publishedRevisionNumber: null,
          revisionNumber: 2,
        });
        for (const resource of resources) {
          const result = await client.callTool({
            name: resource.read,
            arguments: { address: `context-use://${resource.resourceType}/missing` },
          });
          expect(errorCode(result)).toBe('not_found');
        }
      },
    });
    // Foreign resources have not been withdrawn along with this owner's resources.
    for (const resource of resources) {
      const status = await publications[
        resource.resourceType === 'page'
          ? 'pageStatus'
          : resource.resourceType === 'entity'
            ? 'entityStatus'
            : 'assetStatus'
      ]({ ownerId: 'foreign-owner', readableId: resource.readableId });
      expect(status?.publishedAt).toBe(NOW);
    }
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});

test('onboarding resumes a partial seed and retires both linked guides on finish', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-guided-setup-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    const ownerId = OWNER_USER_ID;
    const storage = new LocalStorage(join(dataFolder, 'objects'));
    const pages = new KnowledgePagesService({
      pages: new KnowledgePagesRepository(database),
      storage,
    });
    const profiles = new KnowledgeProfilesRepository(database);
    const seed = () => seedGettingStarted({ ownerId, profiles, pages });
    // Simulate an interruption after the companion is saved but before the walkthrough is written.
    const interrupted = {
      preview: pages.preview.bind(pages),
      create: (input: Parameters<typeof pages.create>[0]) => {
        if (input.markdown.startsWith('# Getting started')) {
          throw new Error('Interrupted seed');
        }
        return pages.create(input);
      },
    };
    await expect(seedGettingStarted({ ownerId, profiles, pages: interrupted })).rejects.toThrow(
      'Interrupted seed',
    );
    await seed();
    await seed();
    await withMcpClient({
      actor: { ...principal, ownerId, clientAuthorizationId: INTERNAL_CLIENT_AUTHORIZATION_ID },
      pagesService: pages,
      retrievalService: new HypermediaRetrievalService({
        retrieval: new HypermediaRetrievalRepository({ database, storage }),
      }),
      run: async (client) => {
        const search = () =>
          client.callTool({
            name: 'search_hypermedia',
            arguments: { query: 'Get me started with Context Use.' },
          });
        const matches = (await search()).structuredContent as { results: { address: string }[] };

        const address = matches.results[0]!.address;
        const guide = await client.callTool({
          name: 'read_knowledge_page',
          arguments: { address },
        });
        expect(guide.structuredContent).toMatchObject({
          title: 'Getting started with Context Use',
          revisionNumber: 1,
          publication: { isPublic: false },
        });
        const { references } = guide.structuredContent as { references: { address: string }[] };
        expect(references).toHaveLength(1);
        const companionAddress = references[0]!.address;
        const companion = await client.callTool({
          name: 'read_knowledge_page',
          arguments: { address: companionAddress },
        });
        expect(companion.structuredContent).toMatchObject({
          title: 'Import existing memories',
          publication: { isPublic: false },
          revisionNumber: 1,
          backlinks: [{ address }],
        });
        const opened = await client.callTool({ name: 'show_resource', arguments: { address } });
        expect(opened._meta).toMatchObject({ address });
        const guideVersion = await readHypermediaCurationGuideVersion(client);
        const archive = (target: string) =>
          client.callTool({
            name: 'archive_knowledge_page',
            arguments: {
              address: target,
              changeMessage: 'Finish the walkthrough',
              guide_version: guideVersion,
            },
          });
        expect(errorCode(await archive(companionAddress))).toBe('resource_in_use');
        for (const target of [address, companionAddress]) {
          expect((await archive(target)).structuredContent).toMatchObject({
            archived: true,
            address: target,
          });
        }
        await seed();
        expect(
          (await client.callTool({ name: 'list_knowledge_pages', arguments: {} }))
            .structuredContent,
        ).toMatchObject({ total: 0, items: [] });
      },
    });
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});

test('collection tools keep UUIDs private and scope page cursors to the query', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'collection-tools-'));
  const database = await createSqliteDatabase({ dataFolder });
  try {
    await runMigrations({ db: database });
    await seedMcpAuthorization(database);
    const pagesService = new KnowledgePagesService({
      pages: new KnowledgePagesRepository(database),
      storage: new LocalStorage(join(dataFolder, 'objects')),
    });
    const collectionsService = new CollectionsService(new CollectionsRepository(database));
    await withMcpClient({
      actor: { ...principal, ownerId: OWNER_USER_ID },
      pagesService,
      collectionsService,
      retrievalService: new HypermediaRetrievalService({
        retrieval: new HypermediaRetrievalRepository({
          database,
          storage: new LocalStorage(join(dataFolder, 'objects')),
        }),
      }),
      entitiesService: new EntitiesService({
        assets: new AssetsRepository(database),
        entities: new EntitiesRepository(database),
      }),
      run: async (client) => {
        const changeMessage = 'Track projects';
        const address = 'context-use://collection/projects';
        const description = 'Current clients and their deliverables';
        const properties = [
          { key: 'stage', title: 'Stage', type: 'category', options: ['Open', 'Done'] },
          { key: 'period', title: 'Project dates', type: 'pageInterval' },
          { key: 'notes', title: 'Notes', type: 'text' },
        ];
        const created = await client.callTool({
          name: 'create_collection',
          arguments: { title: 'Projects', description, properties, changeMessage },
        });
        expect(created.structuredContent).toEqual({
          title: 'Projects',
          description,
          readableId: 'projects',
          properties,
          address,
        });
        await client.callTool({
          name: 'create_collection',
          arguments: { title: 'Archive', description: 'Completed work', changeMessage },
        });
        const list = await client.callTool({ name: 'list_collections', arguments: { limit: 1 } });
        const listed = CollectionListSchema.parse(list.structuredContent);
        expect(listed.total).toBe(2);
        expect(listed.nextCursor).toBeTypeOf('string');
        const second = await client.callTool({
          name: 'list_collections',
          arguments: { cursor: listed.nextCursor },
        });
        expect(second.structuredContent).toMatchObject({ items: [{ address }], nextCursor: null });
        const searched = await client.callTool({
          name: 'search_hypermedia',
          arguments: { query: 'CLIENTS', resourceTypes: ['collection'] },
        });
        expect(searched.structuredContent).toEqual({
          results: [
            {
              resourceType: 'collection',
              address,
              readableId: 'projects',
              title: 'Projects',
              description,
              matchExcerpt: null,
            },
          ],
          truncated: false,
        });
        const guide_version = await readHypermediaCurationGuideVersion(client);
        for (const title of ['Alpha', 'Bravo']) {
          const page = await client.callTool({
            name: 'create_knowledge_page',
            arguments: {
              markdown: `# ${title}\n\nBody`,
              temporalCoverage: '2025~/..',
              guide_version,
              changeMessage,
            },
          });
          const args = {
            address: (page.structuredContent as { address: string }).address,
            guide_version,
            changeMessage,
          };
          const invalid = await client.callTool({
            name: 'update_knowledge_page',
            arguments: { ...args, collections: { projects: { stage: 'Unknown' } } },
          });
          expect(invalid.structuredContent).toMatchObject({
            error: {
              code: 'invalid_collection_property',
              property: 'stage',
              allowedValues: ['Open', 'Done'],
            },
          });
          const collections = { projects: { stage: 'Open' } };
          const edit = await client.callTool({
            name: 'update_knowledge_page',
            arguments: { ...args, collections },
          });
          expect(edit.structuredContent).toEqual({ revisionNumber: 1 });
          expect(edit._meta?.page).toMatchObject({
            collectionDefinitions: [{ address, description, properties }],
            collections,
          });
          expectNoInternalResourceIds(edit._meta);
        }
        const query = {
          address,
          limit: 1,
          filters: [
            { property: 'stage', operator: 'equals', value: 'Open' },
            { property: 'period', operator: 'overlaps', value: '2026-03' },
          ],
        };
        const first = await client.callTool({ name: 'query_collection', arguments: query });
        expect(first.structuredContent).toMatchObject({
          items: [{ title: 'Alpha', properties: { stage: 'Open', period: '2025~/..' } }],
          total: 2,
        });
        const cursor = CollectionResultsSchema.parse(first.structuredContent).nextCursor;
        expect(cursor).toBeTypeOf('string');
        const wrong = await client.callTool({
          name: 'query_collection',
          arguments: { address, cursor },
        });
        expect(errorCode(wrong)).toBe('invalid_cursor');
        const next = await client.callTool({
          name: 'query_collection',
          arguments: { ...query, cursor },
        });
        expect(next.structuredContent).toMatchObject({
          items: [{ title: 'Bravo' }],
          nextCursor: null,
        });
        const blocked = await client.callTool({
          name: 'update_collection',
          arguments: { address, changeMessage, properties: [] },
        });
        expect(blocked.structuredContent).toMatchObject({
          error: { code: 'property_in_use', affected: 2 },
        });
        const read = await client.callTool({ name: 'read_collection', arguments: { address } });
        expect(read.structuredContent).toEqual(created.structuredContent);
        const patch = { collections: { projects: {} }, changeMessage };
        const entityAddress = 'context-use://entity/alpha';
        const missing = await client.callTool({
          name: 'update_resource_collections',
          arguments: { address: entityAddress, ...patch },
        });
        expect(errorCode(missing)).toBe('not_found');
        await database`insert into asset(id,owner_id,readable_id,name,media_type,size_bytes,content_hash,storage_key,created_at,updated_at)
         values ('asset-id',${OWNER_USER_ID},'alpha','Alpha','image/png',1,${new Bun.CryptoHasher('sha256').update('a').digest('hex')},'asset-key',${NOW},${NOW})`;
        const assetAddress = 'context-use://asset/alpha';
        await client.callTool({
          name: 'create_entity',
          arguments: {
            name: 'Alpha',
            entityType: 'organization',
            imageAssetAddress: assetAddress,
            description: 'Customer',
            changeMessage,
          },
        });
        const collections = { projects: { stage: 'Done' } };
        const assigned = await client.callTool({
          name: 'update_resource_collections',
          arguments: { address: entityAddress, collections, changeMessage },
        });
        expect(assigned.structuredContent).toEqual({ address: entityAddress, collections });
        const company = await client.callTool({
          name: 'read_entity',
          arguments: { address: entityAddress },
        });
        expect(company.structuredContent).toMatchObject({
          collections,
          collectionDefinitions: [created.structuredContent],
        });
        expectNoInternalResourceIds(company.structuredContent);
        const asset = await client.callTool({
          name: 'update_resource_collections',
          arguments: { address: assetAddress, ...patch },
        });
        expect(asset.structuredContent).toEqual({
          address: assetAddress,
          collections: patch.collections,
        });
        const filtered = await client.callTool({
          name: 'query_collection',
          arguments: { address, resourceTypes: ['asset'] },
        });
        expect(filtered.structuredContent).toMatchObject({
          items: [{ resourceType: 'asset', address: assetAddress }],
          total: 1,
        });
        const mixed = await client.callTool({
          name: 'query_collection',
          arguments: { address, search: 'alpha' },
        });
        const { items } = CollectionResultsSchema.parse(mixed.structuredContent);
        expect(items.map((item) => item.imageAddress)).toEqual([
          undefined,
          assetAddress,
          undefined,
        ]);
        expect(mixed.structuredContent).toMatchObject({
          items: [
            { resourceType: 'asset', address: assetAddress, properties: {} },
            {
              resourceType: 'entity',
              address: entityAddress,
              title: 'Alpha',
              properties: collections.projects,
            },
            {
              resourceType: 'page',
              address: 'context-use://page/alpha',
              properties: { stage: 'Open' },
            },
          ],
          total: 3,
        });
        const reordered = await client.callTool({
          name: 'update_collection',
          arguments: { address, changeMessage, propertyOrder: ['notes', 'period', 'stage'] },
        });
        expect(reordered.structuredContent).toMatchObject({
          address,
          description,
          properties: [...properties].reverse(),
        });
        const [stored] = await database`select id from collections where readable_id='projects'`;
        expect(JSON.stringify([created, list, second, first, next, blocked, read])).not.toContain(
          stored.id,
        );
      },
    });
  } finally {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  }
});
