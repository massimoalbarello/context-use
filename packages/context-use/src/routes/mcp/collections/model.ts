import { z } from 'zod';
import {
  ResourceCollections,
  type ResourceMemberships,
} from '#backend/models/collections/membership.ts';
import {
  type Collection,
  CollectionSchema,
  PropertyValue,
} from '#backend/models/collections/model.ts';
import { MEMBER_TYPES } from '#backend/models/collections/query.ts';
import { collectionAddress } from '#backend/models/readable-ids/addresses.ts';
import {
  AssetAddressSchema,
  CollectionAddressSchema,
  EntityAddressSchema,
  McpReadableIdSchema,
  PageAddressSchema,
  RecordAddressSchema,
} from '../coordinates.ts';

export const McpCollectionSchema = CollectionSchema.extend({ address: CollectionAddressSchema });
const pagination = { total: z.number().int().nonnegative(), nextCursor: z.string().nullable() };
export const CollectionListSchema = z.object({
  items: z.array(McpCollectionSchema.extend({ memberCount: z.number().int().nonnegative() })),
  ...pagination,
});
export const MemberAddressSchema = z.union([
  EntityAddressSchema,
  PageAddressSchema,
  RecordAddressSchema,
  AssetAddressSchema,
]);
export const CollectionResultsSchema = z.object({
  items: z.array(
    z.object({
      address: MemberAddressSchema,
      resourceType: z.enum(MEMBER_TYPES),
      readableId: McpReadableIdSchema,
      title: z.string(),
      imageAddress: AssetAddressSchema.optional(),
      properties: z.record(McpReadableIdSchema, PropertyValue),
    }),
  ),
  ...pagination,
});
export function mcpCollection({ readableId, title, description, properties }: Collection) {
  return { address: collectionAddress(readableId), readableId, title, description, properties };
}

export const McpMembershipFields = {
  collections: ResourceCollections,
  collectionDefinitions: z.array(McpCollectionSchema),
};
export function mcpMemberships({ collections, collectionDefinitions }: ResourceMemberships) {
  return { collections, collectionDefinitions: collectionDefinitions.map(mcpCollection) };
}
