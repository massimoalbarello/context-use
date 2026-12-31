import { t } from 'elysia';
import type { AssetSummary } from '#backend/models/assets/model.ts';
import { MAX_ASSET_BYTES, MAX_ASSET_NAME_LENGTH } from '#backend/models/assets/model.ts';
import { ReadableIdSchema } from '#backend/routes/api/model.ts';
import { PublicationSchema } from '#backend/routes/api/publications/model.ts';
import { ArchivedAtSchema } from '#backend/routes/api/resource-archiving/state-model.ts';

export const AssetSummarySchema = t.Object({
  archivedAt: ArchivedAtSchema,
  publishedAt: PublicationSchema.properties.publishedAt,
  readableId: ReadableIdSchema,
  name: t.String({ minLength: 1, maxLength: MAX_ASSET_NAME_LENGTH }),
  mediaType: t.String(),
  extension: t.Nullable(t.String()),
  sizeBytes: t.Integer({ minimum: 1, maximum: MAX_ASSET_BYTES }),
  sourceCreatedAt: t.Nullable(t.Date()),
  createdAt: t.Date(),
  updatedAt: t.Date(),
});

export function assetSummaryResponse(asset: AssetSummary) {
  return {
    archivedAt: asset.archivedAt ? new Date(asset.archivedAt) : null,
    publishedAt: asset.publishedAt,
    readableId: asset.readableId,
    name: asset.name,
    mediaType: asset.mediaType,
    extension: asset.extension,
    sizeBytes: asset.sizeBytes,
    sourceCreatedAt: asset.sourceCreatedAt ? new Date(asset.sourceCreatedAt) : null,
    createdAt: new Date(asset.createdAt),
    updatedAt: new Date(asset.updatedAt),
  };
}
