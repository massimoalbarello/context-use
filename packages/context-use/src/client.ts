import type { Elysia } from 'elysia';
import type { z } from 'zod';
import type {
  clientSessionsPlugin,
  faceRecognitionRoutes,
  passkeyPlugin,
  routes,
  syncRoutes,
} from '../dist/types/browser-contract.d.ts';

export type ContextUseApi = Elysia & { '~Routes': typeof routes };
export type ContextUseApiWithFaceRecognition = ContextUseApi & {
  '~Routes': typeof faceRecognitionRoutes;
};
export type ContextUseApiWithSync = ContextUseApi & { '~Routes': typeof syncRoutes };
export type ClientSessionsPlugin = typeof clientSessionsPlugin;
export type PasskeyChangePlugin = typeof passkeyPlugin;
export type PasskeyChange = z.infer<
  PasskeyChangePlugin['endpoints']['beginPasskeyChange']['options']['body']
>;
export { MAX_API_KEY_NAME_LENGTH } from '#backend/models/api-keys/model.ts';
export {
  MAX_ASSET_BYTES,
  MAX_ASSET_MEBIBYTES,
  MAX_ASSET_NAME_LENGTH,
} from '#backend/models/assets/model.ts';
export {
  assetPreviewKind,
  EMBEDDABLE_ASSET_MEDIA_TYPES,
  isEmbeddableAssetMedia,
  isVideoAssetMedia,
} from '#backend/models/assets/presentation.ts';
export {
  type Collection,
  CollectionKey,
  MAX_TITLE as MAX_COLLECTION_TITLE_LENGTH,
  type Property as CollectionProperty,
} from '#backend/models/collections/model.ts';
export {
  type CollectionFilter,
  type CollectionQuery,
  CollectionQuerySchema,
  MEMBER_TYPES,
  type MemberType,
} from '#backend/models/collections/query.ts';
export {
  ENTITY_TYPE_FILTER_LABELS,
  ENTITY_TYPE_FILTERS,
  ENTITY_TYPE_LABELS,
  ENTITY_TYPES,
  type EntityType,
  type EntityTypeFilter,
  MAX_ENTITY_DESCRIPTION_LENGTH,
  MAX_ENTITY_NAME_LENGTH,
  SELF_ENTITY_TYPE,
} from '#backend/models/entities/model.ts';
export type { AssetFaces } from '#backend/models/faces/model.ts';
export { MAX_CHANGE_MESSAGE_LENGTH } from '#backend/models/history/model.ts';
export {
  LINKABLE_RESOURCE_TYPES,
  MAX_HYPERMEDIA_SEARCH_QUERY_LENGTH,
} from '#backend/models/hypermedia-retrieval/model.ts';
export {
  type KnowledgePageIntervalFilter,
  MAX_KNOWLEDGE_PAGE_TITLE_LENGTH,
} from '#backend/models/knowledge-pages/model.ts';
export {
  InvalidTemporalCoverageError,
  MAX_TEMPORAL_COVERAGE_LENGTH,
  parseTemporalCoverage,
  type TemporalCalendarDate,
} from '#backend/models/knowledge-pages/temporal-coverage.ts';
export { MAX_MCP_CLIENT_NAME_LENGTH } from '#backend/models/mcp-client-authorizations/model.ts';
export { publicResourcePath } from '#backend/models/public-resources/paths.ts';
export {
  PUBLICATION_VISIBILITIES,
  type PublicationVisibility,
} from '#backend/models/publications/model.ts';
export type { RecordFilterOptions, RecordListFilters } from '#backend/models/records/model.ts';
export {
  RESOURCE_STATUSES,
  type ResourceStatus,
  type UnarchiveBlocker,
  type UnarchiveResult,
} from '#backend/models/resource-archiving/model.ts';
