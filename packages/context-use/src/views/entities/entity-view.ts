import { ENTITY_TYPES, type Entity, type EntityType } from '#backend/models/entities/model.ts';
import type { Queries } from '#backend/queries.gen.ts';

export type EntityRow = Queries['ListEntities'];

export function entityTypeFrom(value: string | null): EntityType | null {
  if (value === null) {
    return null;
  }
  const entityType = ENTITY_TYPES.find((type) => type === value);
  if (!entityType) {
    throw new Error('Invalid persisted entity type');
  }
  return entityType;
}

export function entityFrom(row: EntityRow): Entity {
  const {
    imagePublicId,
    imagePublishedAt,
    imageId,
    imageReadableId,
    imageName,
    imageMediaType,
    imageExtension,
    imageSizeBytes,
    imageSourceCreatedAt,
    imageCreatedAt,
    imageUpdatedAt,
    ...entity
  } = row;
  return {
    ...entity,
    entityType: entityTypeFrom(entity.entityType),
    isSelf: Boolean(entity.isSelf),
    image:
      imageId &&
      imageReadableId &&
      imageName &&
      imageMediaType &&
      imageSizeBytes !== null &&
      imageCreatedAt &&
      imageUpdatedAt
        ? {
            archivedAt: null,
            publicId: imagePublicId,
            publishedAt: imagePublishedAt,
            id: imageId,
            readableId: imageReadableId,
            name: imageName,
            mediaType: imageMediaType,
            extension: imageExtension,
            sizeBytes: Number(imageSizeBytes),
            sourceCreatedAt: imageSourceCreatedAt,
            createdAt: imageCreatedAt,
            updatedAt: imageUpdatedAt,
          }
        : null,
  };
}
