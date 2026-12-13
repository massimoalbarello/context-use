import { z } from 'zod';
import {
  type Collection,
  CollectionSchema,
  PropertyValue,
} from '#backend/models/collections/model.ts';
import { collectionAddress } from '#backend/models/readable-ids/addresses.ts';
import { CollectionAddressSchema, McpReadableIdSchema, PageAddressSchema } from '../coordinates.ts';

export const McpCollectionSchema = CollectionSchema.extend({ address: CollectionAddressSchema });
const pagination = { total: z.number().int().nonnegative(), nextCursor: z.string().nullable() };
export const CollectionListSchema = z.object({
  items: z.array(McpCollectionSchema.extend({ pageCount: z.number().int().nonnegative() })),
  ...pagination,
});
export const CollectionResultsSchema = z.object({
  items: z.array(
    z.object({
      address: PageAddressSchema,
      readableId: McpReadableIdSchema,
      title: z.string(),
      properties: z.record(McpReadableIdSchema, PropertyValue),
    }),
  ),
  ...pagination,
});
export function mcpCollection({ readableId, title, properties }: Collection) {
  return { address: collectionAddress(readableId), readableId, title, properties };
}
