import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { CollectionQuerySchema } from '#backend/models/collections/query.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import { collectionReadableId, pageAddress } from '#backend/models/readable-ids/addresses.ts';
import type { CollectionsServiceContract } from '#backend/services/collections/service.ts';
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
  mcpCollection,
} from './model.ts';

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
}: {
  server: McpServer;
  principal: McpClientAuthorizationPrincipal;
  collectionsService: CollectionsServiceContract;
}) {
  const { ownerId, clientAuthorizationName: clientName } = principal;
  server.registerTool(
    'create_collection',
    {
      title: 'Create collection',
      description:
        'Create a private collection of pages. Provide optional properties in display order with unique lowercase hyphenated keys. Assign pages with update_knowledge_page.',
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
        'Rename a collection or replace its entire ordered property list. Omit properties to preserve them. Read the current definition first. Keep existing keys when changing labels. Changes that invalidate stored values are rejected.',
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
      if (result.state === 'property_in_use') {
        return mcpToolError({
          code: result.state,
          message:
            'The change would invalidate existing page values. Review affected pages, including archived pages, before changing the schema.',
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
        'Discover private collections, ordered property definitions and active page counts. Pass nextCursor unchanged to continue.',
      inputSchema: McpListInputSchema,
      outputSchema: CollectionListSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ cursor, limit = DEFAULT_MCP_LIST_LIMIT }) => {
      const decoded = decodeMcpCursor({ cursor, list: 'collections' });
      if (decoded.state === 'invalid') {
        return invalidCursor();
      }
      const page = await collectionsService.list({ ownerId, limit, offset: decoded.offset });
      return mcpToolSuccess({
        items: page.items.map((item) => ({ ...mcpCollection(item), pageCount: item.pageCount })),
        total: page.total,
        nextCursor: encodeMcpCursor({ list: 'collections', offset: page.nextOffset }),
      });
    },
  );
  server.registerTool(
    'read_collection',
    {
      title: 'Read collection',
      description:
        'Read a collection and its ordered property definitions. Use query_collection to retrieve member pages.',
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
        'Find active member pages by title search and filters combined with AND. Use keys from read_collection. Dates use YYYY-MM-DD. Use contains for text, in for categories, comparison operators for dates, and equals, isEmpty or isNotEmpty for any property. Repeat the same query with nextCursor to continue.',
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
      const list = 'collection_pages';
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
        items: items.map(({ readableId, title, properties }) => ({
          address: pageAddress(readableId),
          readableId,
          title,
          properties,
        })),
        total,
        nextCursor: encodeMcpCursor({ list, scope, offset: nextOffset }),
      });
    },
  );
}
