import type { AssetSummary } from '#backend/models/assets/model.ts';
import type { Collection } from '#backend/models/collections/model.ts';
import type { Entity, EntityTypeFilter } from '#backend/models/entities/model.ts';
import type {
  KnowledgePageIntervalFilter,
  KnowledgePageSummary,
} from '#backend/models/knowledge-pages/model.ts';
import type { TemporalBounds } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import type { RecordSourceFilters, RecordSummary } from '#backend/models/records/model.ts';
import type { ResourceStatus } from '#backend/models/resource-archiving/model.ts';

export const LINKABLE_RESOURCE_TYPES = ['entity', 'knowledge_page', 'asset', 'record'] as const;
export const HYPERMEDIA_RESOURCE_TYPES = [...LINKABLE_RESOURCE_TYPES, 'collection'] as const;
export const DEFAULT_HYPERMEDIA_SEARCH_LIMIT = 30;
export const MAX_HYPERMEDIA_SEARCH_LIMIT = 50;
export const MAX_HYPERMEDIA_SEARCH_QUERY_LENGTH = 1_000;
export const MAX_HYPERMEDIA_MATCH_EXCERPT_LENGTH = 480;

export type HypermediaResourceType = (typeof HYPERMEDIA_RESOURCE_TYPES)[number];

export type HypermediaRetrievalResult =
  | {
      resourceType: 'collection';
      collection: Collection;
      matchExcerpt: string | null;
    }
  | {
      resourceType: 'entity';
      entity: Entity;
      matchExcerpt: string | null;
    }
  | {
      resourceType: 'knowledge_page';
      knowledgePage: KnowledgePageSummary;
      matchExcerpt: string | null;
    }
  | {
      resourceType: 'asset';
      asset: AssetSummary;
      matchExcerpt: string | null;
    }
  | {
      resourceType: 'record';
      record: RecordSummary;
      matchExcerpt: string | null;
    };

export interface HypermediaRetrievalResults {
  results: HypermediaRetrievalResult[];
  totalMatches: number;
  truncated: boolean;
}

export interface HypermediaRetrievalFilters {
  status?: ResourceStatus;
  visibility?: PublicationVisibility;
  /** When type is present, restrict retrieval to entities with the selected type. */
  entity?: { type?: EntityTypeFilter };
  knowledgePage?: {
    interval?: KnowledgePageIntervalFilter;
    temporalBounds?: TemporalBounds;
  };
  asset?: { kind?: 'entity_image' };
  /** When present, restrict retrieval to records satisfying every supplied field. */
  record?: RecordSourceFilters;
}
