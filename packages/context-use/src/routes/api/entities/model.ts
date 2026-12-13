import { t } from 'elysia';
import type { ResourceMemberships } from '#backend/models/collections/membership.ts';
import {
  ENTITY_TYPE_DESCRIPTION,
  ENTITY_TYPE_FILTERS,
  ENTITY_TYPES,
  type Entity,
  MAX_ENTITY_DESCRIPTION_LENGTH,
  MAX_ENTITY_NAME_LENGTH,
  MIN_ENTITY_DESCRIPTION_LENGTH,
} from '#backend/models/entities/model.ts';
import {
  AssetSummarySchema,
  assetSummaryResponse,
} from '#backend/routes/api/assets/summary-model.ts';
import { membershipResponse, memberships } from '#backend/routes/api/collections/model.ts';
import {
  PaginationMetadataSchema,
  PaginationQuerySchema,
  ReadableIdSchema,
} from '#backend/routes/api/model.ts';
import {
  PublicationSchema,
  PublicationVisibilitySchema,
} from '#backend/routes/api/publications/model.ts';
import {
  ArchivedAtSchema,
  ResourceStatusSchema,
} from '#backend/routes/api/resource-archiving/state-model.ts';

export const EntityTypeSchema = t.UnionEnum(ENTITY_TYPES, {
  description: ENTITY_TYPE_DESCRIPTION,
  default: undefined,
});
export const EntityTypeFilterSchema = t.UnionEnum(ENTITY_TYPE_FILTERS, { default: undefined });

export const EntitySchema = t.Object({
  archivedAt: ArchivedAtSchema,
  publishedAt: PublicationSchema.properties.publishedAt,
  readableId: ReadableIdSchema,
  name: t.String(),
  description: t.String(),
  entityType: t.Nullable(EntityTypeSchema),
  isSelf: t.Boolean(),
  image: t.Nullable(AssetSummarySchema),
  createdAt: t.Date(),
  updatedAt: t.Date(),
});

export const EntityReferenceSchema = t.Object({
  readableId: EntitySchema.properties.readableId,
  name: EntitySchema.properties.name,
  description: EntitySchema.properties.description,
  entityType: EntitySchema.properties.entityType,
  isSelf: EntitySchema.properties.isSelf,
});

export const EntityDetailSchema = t.Object({ ...EntitySchema.properties, ...memberships });

export function entityDetailResponse(entity: Entity & ResourceMemberships) {
  return { ...entityResponse(entity), ...membershipResponse(entity) };
}

export const EntityPreviewSchema = t.Object({
  ...memberships,
  archivedAt: ArchivedAtSchema,
  name: EntitySchema.properties.name,
  description: EntitySchema.properties.description,
  image: t.Nullable(t.Pick(AssetSummarySchema, ['readableId'])),
});

export function entityPreviewResponse(entity: Entity & ResourceMemberships) {
  return {
    ...membershipResponse(entity),
    archivedAt: entity.archivedAt ? new Date(entity.archivedAt) : null,
    name: entity.name,
    description: entity.description,
    image: entity.image ? { readableId: entity.image.readableId } : null,
  };
}

export const EntityIdentityBodySchema = t.Object({
  entityType: t.Optional(
    t.Nullable(EntityTypeSchema, {
      description:
        'Omit to preserve an existing type; null clears it. The self entity always remains a Person.',
    }),
  ),
  name: t.String({ minLength: 1, maxLength: MAX_ENTITY_NAME_LENGTH, pattern: '.*\\S.*' }),
  description: t.String({
    minLength: MIN_ENTITY_DESCRIPTION_LENGTH,
    maxLength: MAX_ENTITY_DESCRIPTION_LENGTH,
    pattern: '.*\\S.*',
  }),
});

export const CreateEntityBodySchema = t.Object({
  ...EntityIdentityBodySchema.properties,
  allowDuplicate: t.Optional(t.Boolean()),
});
export const UpdateEntityBodySchema = t.Object({
  ...EntityIdentityBodySchema.properties,
});
export const SetEntityImageBodySchema = t.Object({
  assetReadableId: ReadableIdSchema,
});
export const EntityParamsSchema = t.Object({ entityReadableId: ReadableIdSchema });
export const EntityListQuerySchema = t.Object({
  status: t.Optional(ResourceStatusSchema),
  visibility: t.Optional(PublicationVisibilitySchema),
  entityType: t.Optional(EntityTypeFilterSchema),
  ...PaginationQuerySchema.properties,
});
export const EntityListSchema = t.Object({
  items: t.Array(EntitySchema),
  ...PaginationMetadataSchema.properties,
});

export function entityResponse(entity: Entity) {
  return {
    archivedAt: entity.archivedAt ? new Date(entity.archivedAt) : null,
    publishedAt: entity.publishedAt,
    readableId: entity.readableId,
    name: entity.name,
    description: entity.description,
    entityType: entity.entityType,
    isSelf: entity.isSelf,
    image: entity.image ? assetSummaryResponse(entity.image) : null,
    createdAt: new Date(entity.createdAt),
    updatedAt: new Date(entity.updatedAt),
  };
}

export function entityReferenceResponse(
  entity: Pick<Entity, 'readableId' | 'name' | 'description' | 'entityType' | 'isSelf'>,
) {
  return {
    readableId: entity.readableId,
    name: entity.name,
    description: entity.description,
    entityType: entity.entityType,
    isSelf: entity.isSelf,
  };
}
