import { z } from 'zod';
import { ResourceCollections } from '#backend/models/collections/membership.ts';
import type {
  KnowledgePage,
  KnowledgePageReference,
  KnowledgePageRevisionSummary,
  KnowledgePageSummary,
} from '#backend/models/knowledge-pages/model.ts';
import { MAX_TEMPORAL_COVERAGE_LENGTH } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import { pageAddress, recordAddress } from '#backend/models/readable-ids/addresses.ts';
import {
  McpReadableIdSchema,
  PageAddressSchema,
  PageReferenceAddressSchema,
  RecordAddressSchema,
} from '#backend/routes/mcp/coordinates.ts';
import { McpEntitySchema, mcpEntity } from '#backend/routes/mcp/entities/model.ts';
import {
  McpPagePublicationSchema,
  mcpPagePublication,
} from '#backend/routes/mcp/publications/model.ts';
import { McpCollectionSchema, mcpCollection } from '../collections/model.ts';

export const McpKnowledgePageSummarySchema = z.object({
  address: PageAddressSchema,
  publication: McpPagePublicationSchema,
  readableId: McpReadableIdSchema,
  title: z.string(),
  excerpt: z.string(),
  temporalCoverage: z.string().max(MAX_TEMPORAL_COVERAGE_LENGTH).nullable(),
  revisionNumber: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const KnowledgePageListOutputSchema = z.object({
  items: z.array(McpKnowledgePageSummarySchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
});

const McpKnowledgePageReferenceSchema = z.object({
  address: PageReferenceAddressSchema,
  page: McpKnowledgePageSummarySchema,
  fragment: McpReadableIdSchema.nullable(),
});

const McpKnowledgePageRevisionSchema = z.object({
  revisionNumber: z.number().int().positive(),
  title: z.string(),
  temporalCoverage: z.string().max(MAX_TEMPORAL_COVERAGE_LENGTH).nullable(),
  author: z.union([
    z.object({ kind: z.literal('owner'), name: z.string() }),
    z.object({ kind: z.literal('mcp_client'), name: z.string() }),
  ]),
  createdAt: z.string().datetime(),
});

export const McpKnowledgePageSchema = McpKnowledgePageSummarySchema.extend({
  collections: ResourceCollections,
  collectionDefinitions: z.array(McpCollectionSchema),
  markdown: z.string(),
  mentions: z.array(McpEntitySchema),
  references: z.array(McpKnowledgePageReferenceSchema),
  recordReferences: z.array(
    z.object({
      address: RecordAddressSchema,
      readableId: McpReadableIdSchema,
      title: z.string().nullable(),
      provider: z.string(),
      kind: z.string(),
      available: z.boolean(),
    }),
  ),
  backlinks: z.array(McpKnowledgePageReferenceSchema),
  revisions: z.array(McpKnowledgePageRevisionSchema),
});

export function mcpKnowledgePageSummary(page: KnowledgePageSummary) {
  return {
    address: pageAddress(page.readableId),
    readableId: page.readableId,
    publication: mcpPagePublication(page),
    title: page.title,
    excerpt: page.excerpt,
    temporalCoverage: page.temporalCoverage,
    revisionNumber: page.revisionNumber,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };
}

function mcpKnowledgePageReference(reference: KnowledgePageReference) {
  const address = pageAddress(reference.page.readableId);
  return {
    address: reference.fragment ? `${address}#${reference.fragment}` : address,
    page: mcpKnowledgePageSummary(reference.page),
    fragment: reference.fragment,
  };
}

function mcpKnowledgePageRevision(revision: KnowledgePageRevisionSummary) {
  return {
    revisionNumber: revision.revisionNumber,
    title: revision.title,
    temporalCoverage: revision.temporalCoverage,
    author: revision.author,
    createdAt: revision.createdAt,
  };
}

export function mcpKnowledgePage(page: KnowledgePage) {
  return {
    ...mcpKnowledgePageSummary(page),
    collections: page.collections,
    collectionDefinitions: page.collectionDefinitions.map(mcpCollection),
    markdown: page.markdown,
    mentions: page.mentions.map(mcpEntity),
    references: page.references.map(mcpKnowledgePageReference),
    recordReferences: page.recordReferences.map(
      ({ readableId, title, provider, kind, available }) => ({
        address: recordAddress(readableId),
        readableId,
        title,
        provider,
        kind,
        available,
      }),
    ),
    backlinks: page.backlinks.map(mcpKnowledgePageReference),
    revisions: page.revisions.map(mcpKnowledgePageRevision),
  };
}

export function mcpArchiveBlockers(blockers: KnowledgePageReference[]) {
  return blockers.map(mcpKnowledgePageReference);
}
