import type { AssetPresentation, AssetSummary } from '#backend/models/assets/model.ts';
import type { Entity } from '#backend/models/entities/model.ts';
import type { PagePublicationStatus } from '#backend/models/publications/model.ts';
import type { ResourceArchiveState } from '#backend/models/resource-archiving/model.ts';
import type { ResourceCollections } from '../collections/membership.ts';
import type { Collection } from '../collections/model.ts';

export const MAX_KNOWLEDGE_PAGE_CHARACTERS = 4_000;
export const MAX_KNOWLEDGE_PAGE_EXCERPT_LENGTH = 280;
export const MAX_KNOWLEDGE_PAGE_TITLE_LENGTH = 240;
export const KNOWLEDGE_PAGE_INTERVAL_FILTERS = ['with', 'without'] as const;

export type KnowledgePageIntervalFilter = (typeof KNOWLEDGE_PAGE_INTERVAL_FILTERS)[number];

export interface KnowledgePageSummary extends PagePublicationStatus, ResourceArchiveState {
  id: string;
  readableId: string;
  title: string;
  excerpt: string;
  temporalCoverage: string | null;
  revisionNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgePageReference {
  page: KnowledgePageSummary;
  fragment: string | null;
}

export interface KnowledgePageRecordReference {
  readableId: string;
  title: string | null;
  provider: string;
  kind: string;
  available: boolean;
}

export interface KnowledgePageRevisionSummary {
  revisionNumber: number;
  title: string;
  temporalCoverage: string | null;
  author: KnowledgePageRevisionAuthor;
  createdAt: string;
}

export type KnowledgePageRevisionAuthor =
  | { kind: 'owner'; name: string }
  | { kind: 'mcp_client'; name: string };

export type KnowledgePageRevisionActor =
  | { kind: 'owner' }
  | { kind: 'mcp_client'; clientAuthorizationId: string; name: string };

export interface KnowledgePageAssetUsage {
  asset: AssetSummary;
  presentation: AssetPresentation;
}

export interface PageMemberships {
  collections: ResourceCollections;
  collectionDefinitions: Collection[];
}

export interface KnowledgePage extends KnowledgePageSummary, PageMemberships {
  markdown: string;
  mentions: Entity[];
  references: KnowledgePageReference[];
  recordReferences: KnowledgePageRecordReference[];
  backlinks: KnowledgePageReference[];
  assetUsages: KnowledgePageAssetUsage[];
  revisions: KnowledgePageRevisionSummary[];
}

export interface KnowledgePagePreview extends KnowledgePageSummary, PageMemberships {
  markdown: string;
  mentions: Entity[];
  recordReferences: KnowledgePageRecordReference[];
}

export interface StoredKnowledgePage extends KnowledgePageSummary {
  collections: ResourceCollections;
  ownerId: string;
  currentRevisionId: string;
  storageKey: string;
  contentHash: string;
  sizeBytes: number;
}

export type StoredKnowledgePageRevision = Pick<
  StoredKnowledgePage,
  'revisionNumber' | 'temporalCoverage' | 'storageKey' | 'contentHash' | 'sizeBytes'
>;

export interface KnowledgePageLinkSet {
  entityReadableIds: string[];
  recordReadableIds: string[];
  pageReferences: Array<{ readableId: string; fragment: string | null }>;
  assetUsages: Array<{ readableId: string; presentation: AssetPresentation }>;
}
