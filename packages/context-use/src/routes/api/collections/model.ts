import { t } from 'elysia';
import { z } from 'zod';
import type { ResourceMemberships } from '#backend/models/collections/membership.ts';
import { MAX_TITLE } from '#backend/models/collections/model.ts';
import { CollectionQuerySchema, MEMBER_TYPES } from '#backend/models/collections/query.ts';
import { AssetSummarySchema } from '../assets/summary-model.ts';
import {
  MAX_LIST_LIMIT,
  PaginationMetadataSchema,
  PaginationQuerySchema,
  ReadableIdSchema,
} from '../model.ts';

const field = { key: ReadableIdSchema, title: t.String() };
const definition = {
  readableId: ReadableIdSchema,
  title: t.String(),
  description: t.Nullable(t.String()),
  properties: t.Array(
    t.Union([
      t.Object({ ...field, type: t.Literal('text') }),
      t.Object({ ...field, type: t.Literal('date') }),
      t.Object({ ...field, type: t.Literal('category'), options: t.Array(t.String()) }),
    ]),
  ),
};
export const CollectionResponse = t.Object(definition);
export const CollectionParams = t.Object({ collectionReadableId: ReadableIdSchema });
export const CollectionListQuery = t.Object({
  ...PaginationQuerySchema.properties,
  search: t.Optional(t.String({ maxLength: MAX_TITLE })),
  memberType: t.Optional(t.UnionEnum(MEMBER_TYPES, { default: undefined })),
});
export const CollectionList = t.Object({
  items: t.Array(t.Object({ ...definition, memberCount: t.Integer() })),
  ...PaginationMetadataSchema.properties,
});
export const CollectionQueryBody = CollectionQuerySchema.extend({
  limit: z.number().int().min(1).max(MAX_LIST_LIMIT).optional(),
  offset: z.number().int().nonnegative().optional(),
});
export const PropertiesResponse = t.Record(t.String(), t.String());
export const CollectionResults = t.Object({
  items: t.Array(
    t.Object({
      resourceType: t.UnionEnum(MEMBER_TYPES),
      readableId: ReadableIdSchema,
      title: t.String(),
      image: t.Optional(t.Pick(AssetSummarySchema, ['readableId'])),
      properties: PropertiesResponse,
    }),
  ),
  ...PaginationMetadataSchema.properties,
});

export const memberships = {
  collections: t.Nullable(t.Record(t.String(), PropertiesResponse)),
  collectionDefinitions: t.Array(CollectionResponse),
};

export function membershipResponse({ collections, collectionDefinitions }: ResourceMemberships) {
  return { collections, collectionDefinitions };
}
