import { t } from 'elysia';
import { z } from 'zod';
import { CollectionsPatch } from '#backend/models/collections/membership.ts';
import {
  KNOWLEDGE_PAGE_INTERVAL_FILTERS,
  type KnowledgePage,
  type KnowledgePagePreview,
  type KnowledgePageRecordReference,
  type KnowledgePageReference,
  type KnowledgePageRevisionSummary,
  type KnowledgePageSummary,
  MAX_KNOWLEDGE_PAGE_EXCERPT_LENGTH,
} from '#backend/models/knowledge-pages/model.ts';
import { MAX_TEMPORAL_COVERAGE_LENGTH } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import {
  AssetSummarySchema,
  assetSummaryResponse,
} from '#backend/routes/api/assets/summary-model.ts';
import { EntitySchema, entityResponse } from '#backend/routes/api/entities/model.ts';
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
import { ChangeMessageSchema } from '../../change-message.ts';
import { CollectionResponse, PropertiesResponse } from '../collections/model.ts';

export const KnowledgePageSummarySchema = t.Object({
  archivedAt: ArchivedAtSchema,
  publishedAt: PublicationSchema.properties.publishedAt,
  publishedRevisionNumber: t.Nullable(t.Integer({ minimum: 1 })),
  readableId: ReadableIdSchema,
  title: t.String(),
  excerpt: t.String({ maxLength: MAX_KNOWLEDGE_PAGE_EXCERPT_LENGTH }),
  temporalCoverage: t.Nullable(t.String({ maxLength: MAX_TEMPORAL_COVERAGE_LENGTH })),
  revisionNumber: t.Integer({ minimum: 1 }),
  createdAt: t.Date(),
  updatedAt: t.Date(),
});

export const KnowledgePageReferenceSchema = t.Object({
  page: KnowledgePageSummarySchema,
  fragment: t.Nullable(ReadableIdSchema),
});

export const KnowledgePageRevisionSummarySchema = t.Object({
  revisionNumber: t.Integer({ minimum: 1 }),
  title: t.String(),
  temporalCoverage: t.Nullable(t.String({ maxLength: MAX_TEMPORAL_COVERAGE_LENGTH })),
  author: t.Union([
    t.Object({ kind: t.Literal('owner'), name: t.String() }),
    t.Object({ kind: t.Literal('mcp_client'), name: t.String() }),
  ]),
  createdAt: t.Date(),
});

export const KnowledgePageAssetUsageSchema = t.Object({
  asset: AssetSummarySchema,
  presentation: t.Union([t.Literal('embed'), t.Literal('attachment')]),
});

const KnowledgePageRecordReferenceSchema = t.Object({
  readableId: ReadableIdSchema,
  title: t.Nullable(t.String()),
  provider: t.String(),
  kind: t.String(),
  available: t.Boolean(),
});

const memberships = {
  collections: t.Nullable(t.Record(t.String(), PropertiesResponse)),
  collectionDefinitions: t.Array(CollectionResponse),
};
export const KnowledgePageSchema = t.Object({
  ...KnowledgePageSummarySchema.properties,
  ...memberships,
  markdown: t.String(),
  mentions: t.Array(EntitySchema),
  references: t.Array(KnowledgePageReferenceSchema),
  recordReferences: t.Array(KnowledgePageRecordReferenceSchema),
  backlinks: t.Array(KnowledgePageReferenceSchema),
  assetUsages: t.Array(KnowledgePageAssetUsageSchema),
  revisions: t.Array(KnowledgePageRevisionSummarySchema),
});

export const KnowledgePagePreviewSchema = t.Object({
  ...KnowledgePageSummarySchema.properties,
  ...memberships,
  markdown: t.String(),
  mentions: t.Array(EntitySchema),
  recordReferences: t.Array(KnowledgePageRecordReferenceSchema),
});

export const CreateKnowledgePageBodySchema = t.Object({
  markdown: t.String({ minLength: 1 }),
  temporalCoverage: t.Optional(t.Nullable(t.String({ maxLength: MAX_TEMPORAL_COVERAGE_LENGTH }))),
  allowDuplicate: t.Optional(t.Boolean()),
});

export const UpdateKnowledgePageBodySchema = z.object({
  changeMessage: ChangeMessageSchema,
  expectedRevisionNumber: z.number().int().positive().optional(),
  markdown: z.string().min(1).optional(),
  temporalCoverage: z.string().max(MAX_TEMPORAL_COVERAGE_LENGTH).nullable().optional(),
  collections: CollectionsPatch.optional(),
});

export const KnowledgePageParamsSchema = t.Object({ pageReadableId: ReadableIdSchema });
export const KnowledgePageListSchema = t.Object({
  items: t.Array(KnowledgePageSummarySchema),
  ...PaginationMetadataSchema.properties,
});
export const KnowledgePageListQuerySchema = t.Object({
  status: t.Optional(ResourceStatusSchema),
  entityReadableId: t.Optional(ReadableIdSchema),
  order: t.Optional(t.Literal('timeline')),
  visibility: t.Optional(PublicationVisibilitySchema),
  ...PaginationQuerySchema.properties,
  interval: t.Optional(
    t.Union([
      t.Literal(KNOWLEDGE_PAGE_INTERVAL_FILTERS[0]),
      t.Literal(KNOWLEDGE_PAGE_INTERVAL_FILTERS[1]),
    ]),
  ),
  time: t.Optional(t.String({ minLength: 1, maxLength: MAX_TEMPORAL_COVERAGE_LENGTH })),
});

export function pageSummaryResponse(page: KnowledgePageSummary) {
  return {
    archivedAt: page.archivedAt ? new Date(page.archivedAt) : null,
    publishedAt: page.publishedAt,
    publishedRevisionNumber: page.publishedRevisionNumber,
    readableId: page.readableId,
    title: page.title,
    excerpt: page.excerpt,
    temporalCoverage: page.temporalCoverage,
    revisionNumber: page.revisionNumber,
    createdAt: new Date(page.createdAt),
    updatedAt: new Date(page.updatedAt),
  };
}

function pageReferenceResponse(reference: KnowledgePageReference) {
  return { page: pageSummaryResponse(reference.page), fragment: reference.fragment };
}

function recordReferenceResponse({
  readableId,
  title,
  provider,
  kind,
  available,
}: KnowledgePageRecordReference) {
  return { readableId, title, provider, kind, available };
}

function pageRevisionResponse(revision: KnowledgePageRevisionSummary) {
  return { ...revision, createdAt: new Date(revision.createdAt) };
}

export function knowledgePageResponse(page: KnowledgePage) {
  return {
    ...pageSummaryResponse(page),
    collections: page.collections,
    collectionDefinitions: page.collectionDefinitions,
    markdown: page.markdown,
    mentions: page.mentions.map(entityResponse),
    references: page.references.map(pageReferenceResponse),
    recordReferences: page.recordReferences.map(recordReferenceResponse),
    backlinks: page.backlinks.map(pageReferenceResponse),
    assetUsages: page.assetUsages.map(({ asset, presentation }) => ({
      asset: assetSummaryResponse(asset),
      presentation,
    })),
    revisions: page.revisions.map(pageRevisionResponse),
  };
}

export function knowledgePagePreviewResponse(page: KnowledgePagePreview) {
  return {
    ...pageSummaryResponse(page),
    collections: page.collections,
    collectionDefinitions: page.collectionDefinitions,
    markdown: page.markdown,
    mentions: page.mentions.map(entityResponse),
    recordReferences: page.recordReferences.map(recordReferenceResponse),
  };
}
