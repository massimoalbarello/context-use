import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { CollectionsPatch, ResourceCollections } from '#backend/models/collections/membership.ts';
import { MAX_TITLE } from '#backend/models/collections/model.ts';
import { CollectionQuerySchema } from '#backend/models/collections/query.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import {
  ASSET_ADDRESS_PREFIX,
  assetAddress,
  assetReadableId,
  collectionReadableId,
  ENTITY_ADDRESS_PREFIX,
  entityAddress,
  entityReadableId,
  PAGE_ADDRESS_PREFIX,
  pageAddress,
  pageReadableId,
  recordAddress,
  recordReadableId,
} from '#backend/models/readable-ids/addresses.ts';
import type { CollectionsServiceContract } from '#backend/services/collections/service.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import { ChangeMessageSchema } from '../../change-message.ts';
import { CreateCollectionSchema, UpdateCollectionSchema } from '../../collections.ts';
import { CollectionAddressSchema } from '../coordinates.ts';
import {
  DEFAULT_MCP_LIST_LIMIT,
  decodeMcpCursor,
  encodeMcpCursor,
  McpListInputSchema,
} from '../pagination.ts';
import { MCP_READ_TOOL_ANNOTATIONS, MCP_WRITE_TOOL_ANNOTATIONS } from '../tool-annotations.ts';
import { mcpToolError, mcpToolSuccess } from '../tool-result.ts';
import {
  CollectionListSchema,
  CollectionResultsSchema,
  McpCollectionSchema,
  MemberAddressSchema,
  mcpCollection,
} from './model.ts';

const memberAddresses = {
  entity: entityAddress,
  page: pageAddress,
  record: recordAddress,
  asset: assetAddress,
};

function memberFromAddress(address: string) {
  if (address.startsWith(PAGE_ADDRESS_PREFIX)) {
    return { resourceType: 'page', readableId: pageReadableId(address) } as const;
  }
  if (address.startsWith(ENTITY_ADDRESS_PREFIX)) {
    return { resourceType: 'entity', readableId: entityReadableId(address) } as const;
  }
  if (address.startsWith(ASSET_ADDRESS_PREFIX)) {
    return { resourceType: 'asset', readableId: assetReadableId(address) } as const;
  }
  return { resourceType: 'record', readableId: recordReadableId(address) } as const;
}

function invalidCursor() {
  return mcpToolError({
    code: 'invalid_cursor',
    message: 'Restart without a cursor when changing the collection, filters or sort.',
  });
}
function notFound() {
  return mcpToolError({ code: 'not_found', message: 'Collection not found.' });
}

export function registerCollectionTools({
  server,
  principal,
  collectionsService,
  pagesService,
}: {
  server: McpServer;
  principal: McpClientAuthorizationPrincipal;
  pagesService: Pick<KnowledgePagesServiceContract, 'update'>;
  collectionsService: CollectionsServiceContract;
}) {
  const { ownerId, clientAuthorizationName: clientName } = principal;
  server.registerTool(
    'create_collection',
    {
      title: 'Create collection',
      description:
        'Create a private collection only when the user explicitly requests a new collection. Check list_collections first to avoid duplicates. Never create one automatically when saving a resource. Describe which entities, pages, assets or records belong. Provide optional properties in display order with unique lowercase hyphenated keys. Assign members with update_resource_collections.',
      inputSchema: CreateCollectionSchema,
      outputSchema: McpCollectionSchema,
      annotations: MCP_WRITE_TOOL_ANNOTATIONS,
    },
    async ({ changeMessage, ...definition }) => {
      const result = await collectionsService.create({
        ...definition,
        ownerId,
        change: { clientName, message: changeMessage },
      });
      return result.state === 'saved'
        ? mcpToolSuccess(mcpCollection(result.collection))
        : mcpToolError({
            code: 'collection_title_conflict',
            message:
              'This collection key already exists. Read the existing collection or choose a different title.',
          });
    },
  );
  server.registerTool(
    'update_collection',
    {
      title: 'Update collection',
      description:
        'Change a collection title or description, reorder existing properties with propertyOrder, or replace the entire property list with properties. Read the current definition first. Keep existing keys when changing labels. Changes that invalidate stored values are rejected.',
      inputSchema: UpdateCollectionSchema.extend({ address: CollectionAddressSchema }),
      outputSchema: McpCollectionSchema,
      annotations: MCP_WRITE_TOOL_ANNOTATIONS,
    },
    async ({ address, changeMessage, ...definition }) => {
      const result = await collectionsService.update({
        ...definition,
        ownerId,
        readableId: collectionReadableId(address),
        change: { clientName, message: changeMessage },
      });
      if (result.state === 'not_found') {
        return notFound();
      }
      if (result.state === 'invalid_property_order') {
        return mcpToolError({
          code: result.state,
          message:
            'Read the collection again. Send each existing key once in propertyOrder and omit properties.',
        });
      }
      if (result.state === 'property_in_use') {
        return mcpToolError({
          code: result.state,
          message:
            'The change would invalidate stored values. Clear affected properties first. Archived resources and deleted records retain their values.',
          details: { property: result.property, affected: result.affected },
        });
      }
      return mcpToolSuccess(mcpCollection(result.collection));
    },
  );
  server.registerTool(
    'list_collections',
    {
      title: 'List collections',
      description:
        'Find existing private collections by title or description before saving resources. Search by a short topic or omit search to browse. Use the description, ordered properties and active member count to assess fit. Repeat the same search with nextCursor to continue.',
      inputSchema: McpListInputSchema.extend({
        search: z.string().trim().max(MAX_TITLE).optional(),
      }),
      outputSchema: CollectionListSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ cursor, limit = DEFAULT_MCP_LIST_LIMIT, search }) => {
      const scope = search
        ? new Bun.CryptoHasher('sha256').update(search).digest('hex')
        : undefined;
      const decoded = decodeMcpCursor({ cursor, list: 'collections', scope });
      if (decoded.state === 'invalid') {
        return invalidCursor();
      }
      const page = await collectionsService.list({
        ownerId,
        search,
        limit,
        offset: decoded.offset,
      });
      return mcpToolSuccess({
        items: page.items.map((item) => ({
          ...mcpCollection(item),
          memberCount: item.memberCount,
        })),
        total: page.total,
        nextCursor: encodeMcpCursor({ list: 'collections', scope, offset: page.nextOffset }),
      });
    },
  );
  server.registerTool(
    'read_collection',
    {
      title: 'Read collection',
      description:
        'Read a collection and its ordered property definitions. Use query_collection to retrieve members or show_resource to display the table in chat.',
      inputSchema: z.object({ address: CollectionAddressSchema }),
      outputSchema: McpCollectionSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ address }) => {
      const collection = await collectionsService.find({
        ownerId,
        readableId: collectionReadableId(address),
      });
      return collection ? mcpToolSuccess(mcpCollection(collection)) : notFound();
    },
  );
  server.registerTool(
    'query_collection',
    {
      title: 'Query collection',
      description:
        'Find active entities, pages, assets and records by name or title and filters combined with AND. Use keys from read_collection. Dates use YYYY-MM-DD. Use contains for partial matches on any property, in for categories, comparison operators for dates, and equals, isEmpty or isNotEmpty for any property. Set sort.property to null to sort by name or title. Repeat the same query with nextCursor to continue.',
      inputSchema: McpListInputSchema.extend({
        address: CollectionAddressSchema,
        ...CollectionQuerySchema.shape,
      }),
      outputSchema: CollectionResultsSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ address, cursor, limit = DEFAULT_MCP_LIST_LIMIT, ...query }) => {
      const scope = new Bun.CryptoHasher('sha256')
        .update(JSON.stringify([address, query]))
        .digest('hex');
      const list = 'collection_members';
      const decoded = decodeMcpCursor({ cursor, list, scope });
      if (decoded.state === 'invalid') {
        return invalidCursor();
      }
      const result = await collectionsService.query({
        ...query,
        ownerId,
        readableId: collectionReadableId(address),
        limit,
        offset: decoded.offset,
      });
      if (result.state === 'not_found') {
        return notFound();
      }
      if (result.state === 'invalid_query') {
        return mcpToolError({ code: result.state, message: result.message });
      }
      const { items, total, nextOffset } = result.page;
      return mcpToolSuccess({
        items: items.map(({ resourceType, readableId, title, image, properties }) => ({
          resourceType,
          address: memberAddresses[resourceType](readableId),
          readableId,
          title,
          imageAddress: image ? assetAddress(image.readableId) : undefined,
          properties,
        })),
        total,
        nextCursor: encodeMcpCursor({ list, scope, offset: nextOffset }),
      });
    },
  );

  server.registerTool(
    'update_resource_collections',
    {
      title: 'Update resource collections',
      description:
        'Patch private membership and properties on an entity, page, asset or synced record without editing its content. Use the collection readableId from list_collections as the key with {} to join, null to leave, or an object of property keys and values. Set a property to null to clear it. Omitted keys are preserved.',
      inputSchema: z.object({
        address: MemberAddressSchema,
        collections: CollectionsPatch,
        changeMessage: ChangeMessageSchema,
      }),
      outputSchema: z.object({ address: MemberAddressSchema, collections: ResourceCollections }),
      annotations: MCP_WRITE_TOOL_ANNOTATIONS,
    },
    async ({ address, collections, changeMessage }) => {
      const member = memberFromAddress(address);
      const result =
        member.resourceType === 'page'
          ? await pagesService.update({
              ownerId,
              readableId: member.readableId,
              collections,
              message: changeMessage,
              actor: {
                kind: 'mcp_client',
                name: clientName,
                clientAuthorizationId: principal.clientAuthorizationId,
              },
            })
          : await collectionsService.updateMember({
              ownerId,
              collections,
              change: { clientName, message: changeMessage },
              ...member,
            });
      if (result.state === 'saved') {
        return mcpToolSuccess({
          address,
          collections: 'page' in result ? result.page.collections : result.collections,
        });
      }
      if (result.state === 'invalid_collection_property') {
        const { state, message, ...details } = result;
        return mcpToolError({ code: state, message, details });
      }
      return mcpToolError({ code: 'not_found', message: 'Resource not found.' });
    },
  );
}
