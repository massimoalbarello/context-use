import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import { createLogger } from '#backend/lib/logger.ts';
import type { Storage } from '#backend/lib/storage/storage.ts';
import { FileVerificationError, readVerifiedText } from '#backend/lib/storage/verified-file.ts';
import type { Property } from '#backend/models/collections/model.ts';
import type {
  HypermediaResourceType,
  HypermediaRetrievalFilters,
  HypermediaRetrievalResult,
  HypermediaRetrievalResults,
} from '#backend/models/hypermedia-retrieval/model.ts';
import { MAX_HYPERMEDIA_SEARCH_LIMIT } from '#backend/models/hypermedia-retrieval/model.ts';
import { parseKnowledgePageMarkdown } from '#backend/models/knowledge-pages/markdown.ts';
import { recordSearchText } from '#backend/models/records/search.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { entityTypeFrom } from '#backend/views/entities/entity-view.ts';
import type { HypermediaRetrievalRepositoryContract } from './contract.ts';
import { BODY_SNIPPET_COLUMN, type SnippetDocument, searchSnippets } from './snippets.ts';

type SearchRow = Queries['SearchHypermedia'];

function queryTokens(query: string): string[] {
  return [...query.matchAll(/[\p{L}\p{N}]+/gu)].map(([token]) => token.toLowerCase());
}

function ftsQuery(query: string): string | null {
  const tokens = [...new Set(queryTokens(query))];
  return tokens.length > 0 ? tokens.map((token) => `"${token}"*`).join(' OR ') : null;
}

function imageFrom(row: SearchRow) {
  return row.imageId &&
    row.imageReadableId &&
    row.imageName &&
    row.imageMediaType &&
    row.imageSizeBytes !== null &&
    row.imageCreatedAt &&
    row.imageUpdatedAt
    ? {
        archivedAt: null,
        publicId: row.imagePublicId,
        publishedAt: row.imagePublishedAt,
        id: row.imageId,
        readableId: row.imageReadableId,
        name: row.imageName,
        mediaType: row.imageMediaType,
        extension: row.imageExtension,
        sizeBytes: Number(row.imageSizeBytes),
        sourceCreatedAt: row.imageSourceCreatedAt,
        createdAt: row.imageCreatedAt,
        updatedAt: row.imageUpdatedAt,
      }
    : null;
}

function collectionFrom(row: SearchRow) {
  if (!row.collectionTitle || !row.collectionProperties) {
    throw new Error('Hypermedia collection search projection is incomplete');
  }
  return {
    readableId: row.readableId,
    title: row.collectionTitle,
    description: row.collectionDescription,
    properties: JSON.parse(row.collectionProperties) as Property[],
  };
}

function resultFrom({
  row,
  excerpt,
}: {
  row: SearchRow;
  excerpt: string | null;
}): HypermediaRetrievalResult {
  if (row.resourceType === 'collection') {
    return {
      resourceType: row.resourceType,
      collection: collectionFrom(row),
      matchExcerpt: excerpt,
    };
  }
  if (row.resourceType === 'entity') {
    if (!(row.entityId && row.entityName && row.entityDescription)) {
      throw new Error('Hypermedia entity search projection is incomplete');
    }
    return {
      resourceType: row.resourceType,
      entity: {
        archivedAt: row.archivedAt,
        publicId: row.entityPublicId,
        publishedAt: row.entityPublishedAt,
        id: row.entityId,
        readableId: row.readableId,
        name: row.entityName,
        description: row.entityDescription,
        entityType: entityTypeFrom(row.entityType),
        isSelf: Boolean(row.isSelf),
        image: imageFrom(row),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      matchExcerpt: excerpt,
    };
  }
  if (row.resourceType === 'knowledge_page') {
    if (!(row.pageId && row.pageTitle !== null && row.pageExcerpt !== null && row.revisionNumber)) {
      throw new Error('Hypermedia knowledge-page search projection is incomplete');
    }
    return {
      resourceType: row.resourceType,
      knowledgePage: {
        archivedAt: row.archivedAt,
        publicId: row.pagePublicId,
        publishedAt: row.pagePublishedAt,
        publishedRevisionNumber: row.publishedRevisionNumber,
        id: row.pageId,
        readableId: row.readableId,
        title: row.pageTitle,
        excerpt: row.pageExcerpt,
        temporalCoverage: row.temporalCoverage,
        revisionNumber: Number(row.revisionNumber),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      matchExcerpt: excerpt,
    };
  }
  if (row.resourceType === 'record') {
    if (!(row.recordKind && row.recordTitle !== null && row.recordProvider && row.recordId)) {
      throw new Error('Hypermedia record search projection is incomplete');
    }
    return {
      resourceType: row.resourceType,
      record: {
        publicId: row.recordPublicId,
        publishedAt: row.recordPublishedAt,
        readableId: row.readableId,
        title: row.recordTitle,
        source: {
          provider: row.recordProvider,
          kind: row.recordKind,
          id: row.recordId,
          url: row.sourceUrl,
        },
        sourceCreatedAt: row.sourceCreatedAt,
        sourceUpdatedAt: row.sourceUpdatedAt,
        sourceOccurredAt: row.sourceOccurredAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
      matchExcerpt: excerpt,
    };
  }
  if (!(row.assetId && row.assetName && row.mediaType && row.assetSizeBytes !== null)) {
    throw new Error('Hypermedia asset search projection is incomplete');
  }
  return {
    resourceType: row.resourceType,
    asset: {
      archivedAt: row.archivedAt,
      publicId: row.assetPublicId,
      publishedAt: row.assetPublishedAt,
      id: row.assetId,
      readableId: row.readableId,
      name: row.assetName,
      mediaType: row.mediaType,
      extension: row.assetExtension,
      sizeBytes: Number(row.assetSizeBytes),
      sourceCreatedAt: row.assetSourceCreatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
    matchExcerpt: excerpt,
  };
}

function snippetDocumentFrom(row: SearchRow): SnippetDocument {
  return {
    readableId: row.readableId,
    label:
      row.entityName ??
      row.assetName ??
      row.pageTitle ??
      row.recordTitle ??
      row.collectionTitle ??
      '',
    summary: row.entityDescription ?? row.pageExcerpt ?? row.collectionDescription ?? '',
    body: '',
    metadata: [row.mediaType, row.assetExtension].filter(Boolean).join(' '),
    column: row.resourceType === 'record' ? (-1 as const) : BODY_SNIPPET_COLUMN,
  };
}

export class HypermediaRetrievalRepository implements HypermediaRetrievalRepositoryContract {
  private readonly logger = createLogger({ scope: 'hypermedia-retrieval' });
  private readonly sql: TypedSQL<Queries>;

  constructor(private readonly dependencies: { database: SQL; storage: Storage }) {
    this.sql = withTypes<Queries>(dependencies.database);
  }

  private async readSnippetText(row: SearchRow): Promise<string | null> {
    if (!(row.storageKey && row.contentHash && row.contentSizeBytes !== null)) {
      throw new Error('Search file reference is incomplete');
    }
    try {
      return await readVerifiedText({
        storage: this.dependencies.storage,
        storageKey: row.storageKey,
        contentHash: row.contentHash,
        sizeBytes: Number(row.contentSizeBytes),
        label: `Search resource ${row.readableId}`,
      });
    } catch (error) {
      if (row.resourceType !== 'knowledge_page' || !(error instanceof FileVerificationError)) {
        throw error;
      }
      this.logger.warn(
        { err: error, revisionNumber: row.revisionNumber },
        'Omitting search snippet for an unverifiable page revision',
      );
      return null;
    }
  }

  private async *snippetDocuments(rows: SearchRow[]): AsyncGenerator<SnippetDocument | null> {
    for (const row of rows) {
      const document = snippetDocumentFrom(row);
      if (row.resourceType !== 'knowledge_page' && row.resourceType !== 'record') {
        yield document;
        continue;
      }
      const text = await this.readSnippetText(row);
      if (text === null) {
        yield null;
        continue;
      }
      if (row.resourceType === 'knowledge_page') {
        document.body = parseKnowledgePageMarkdown(text).searchableText;
      } else {
        if (!(row.recordProvider && row.recordKind)) {
          throw new Error('Hypermedia record search projection is incomplete');
        }
        const projection = recordSearchText({
          body: text,
          source: { provider: row.recordProvider, kind: row.recordKind },
        });
        document.body = projection.body;
        document.metadata = projection.metadata;
      }
      yield document;
    }
  }

  async search({
    ownerId,
    query,
    resourceTypes,
    limit,
    filters,
  }: {
    ownerId: string;
    query: string;
    resourceTypes: HypermediaResourceType[];
    limit: number;
    filters?: HypermediaRetrievalFilters;
  }): Promise<HypermediaRetrievalResults> {
    const expression = ftsQuery(query);
    if (!expression) {
      return { results: [], totalMatches: 0, truncated: false };
    }
    const { status = 'active', visibility = 'all' } = filters ?? {};
    const selectedTypes = JSON.stringify(resourceTypes);
    const entitiesOnly = filters?.entity?.type !== undefined;
    const entityType = filters?.entity?.type ?? 'all';
    const pageInterval = filters?.knowledgePage?.interval ?? null;
    const filterStart = filters?.knowledgePage?.temporalBounds?.start ?? null;
    const filterEnd = filters?.knowledgePage?.temporalBounds?.end ?? null;
    const assetKind = filters?.asset?.kind ?? null;
    const recordsOnly = filters?.record !== undefined;
    const provider = filters?.record?.provider ?? null;
    const recordKind = filters?.record?.kind ?? null;
    const createdFrom = filters?.record?.createdFrom ?? null;
    const createdTo = filters?.record?.createdTo ?? null;
    const updatedFrom = filters?.record?.updatedFrom ?? null;
    const updatedTo = filters?.record?.updatedTo ?? null;
    const boundedLimit = Math.min(Math.max(limit, 1), MAX_HYPERMEDIA_SEARCH_LIMIT);
    // One statement pins rank, count, metadata and immutable file references to the same snapshot.
    // File reads happen after it completes, so they never hold a database transaction open.
    const rows = await this.sql.SearchHypermedia`
      /* @notNull resourceType readableId createdAt updatedAt total */
      /* @type total number */
      /* @type archivedAt string | null */
      /* @type resourceType import('#backend/models/hypermedia-retrieval/model.ts').HypermediaResourceType */
      /* @type isSelf number */
      /* @type revisionNumber number */
      /* @type storageKey string */
      /* @type contentHash string */
      /* @type contentSizeBytes number */
      /* @type createdAt string */
      /* @type updatedAt string */
      with selected_type as (
        select value as "resourceType" from json_each(${selectedTypes})
      ), matching_document as materialized (
        select document."id", document."resource_type", document."readable_id",
          bm25("hypermedia_search_fts", 8.0, 6.0, 3.0, 1.0, 2.0) as "relevance"
        from "hypermedia_search_fts"
        join "hypermedia_search_resource" document
          on document."id" = "hypermedia_search_fts"."rowid"
        left join "collections" collection
          on document."resource_type" = 'collection'
         and collection."owner_id" = document."owner_id"
         and collection."readable_id" = document."readable_id"
         and ${status} = 'active'
        left join "entity" entity
          on document."resource_type" = 'entity'
         and entity."owner_id" = document."owner_id"
         and entity."readable_id" = document."readable_id"
         and (${status} = 'archived') = (entity."archived_at" is not null)
        left join "knowledge_page" page
          on document."resource_type" = 'knowledge_page'
         and page."owner_id" = document."owner_id"
         and page."readable_id" = document."readable_id"
         and (${status} = 'archived') = (page."archived_at" is not null)
        left join "knowledge_page_revision" revision
          on revision."owner_id" = page."owner_id" and revision."id" = page."current_revision_id"
        left join "asset" asset
          on document."resource_type" = 'asset'
         and asset."owner_id" = document."owner_id"
         and asset."readable_id" = document."readable_id"
         and (${status} = 'archived') = (asset."archived_at" is not null)
        left join "record" record
          on document."resource_type" = 'record'
         and record."owner_id" = document."owner_id"
         and record."readable_id" = document."readable_id"
         and record."deleted_at" is null and ${status} = 'active'
        where "hypermedia_search_fts" match ${expression}
          and document."owner_id" = ${ownerId}
          and document."resource_type" in (select "resourceType" from selected_type)
          and (${visibility} = 'all' or (${visibility} = 'public') = (
            (entity."published_at" is not null) or (page."published_at" is not null) or (asset."published_at" is not null) or (record."published_at" is not null)
          ))
          and (${entitiesOnly} = false or (document."resource_type" = 'entity'
            and (${entityType} = 'all' or entity."entity_type" = ${entityType}
              or (${entityType} = 'untyped' and entity."entity_type" is null))))
          and (${recordsOnly} = false or document."resource_type" = 'record')
          and (${provider} is null or record."provider" = ${provider})
          and (${recordKind} is null or record."kind" = ${recordKind})
          and (${createdFrom} is null or julianday(record."source_created_at") >= julianday(${createdFrom}))
          and (${createdTo} is null or julianday(record."source_created_at") < julianday(${createdTo}))
          and (${updatedFrom} is null or julianday(record."source_updated_at") >= julianday(${updatedFrom}))
          and (${updatedTo} is null or julianday(record."source_updated_at") < julianday(${updatedTo}))

          and (
            (document."resource_type" = 'entity' and entity."id" is not null)
            or (document."resource_type" = 'knowledge_page' and page."id" is not null)
            or (document."resource_type" = 'asset' and asset."id" is not null)
            or (document."resource_type" = 'record' and record."readable_id" is not null)
            or (document."resource_type" = 'collection' and collection."id" is not null)
          )
          and (
            document."resource_type" <> 'knowledge_page'
            or ${pageInterval} is null
            or (${pageInterval} = 'without' and revision."temporal_coverage" is null)
            or (${pageInterval} = 'with' and revision."temporal_coverage" is not null)
          )
          and (
            document."resource_type" <> 'knowledge_page'
            or ${filterStart} is null
            or (
              revision."temporal_coverage" is not null and
              (${filterEnd} is null or revision."temporal_start_ms" < ${filterEnd})
              and (revision."temporal_end_exclusive_ms" is null
                or revision."temporal_end_exclusive_ms" > ${filterStart})
            )
          )
          and (
            document."resource_type" <> 'asset'
            or ${assetKind} is null
            or (
              asset."media_type" like 'image/%'
              and not exists (
                select 1 from "entity" assignment
                where assignment."owner_id" = asset."owner_id"
                  and assignment."image_asset_id" = asset."id"
              )
            )
          )
      ), selected_document as (
        select * from matching_document
        order by "relevance", "resource_type", "readable_id"
        limit ${boundedLimit}
      )
      select (select count(*) from matching_document) as "total", document."resource_type" as "resourceType",
        document."readable_id" as "readableId",
        collection."title" as "collectionTitle", collection."description" as "collectionDescription",
        collection."properties" as "collectionProperties",
        coalesce(entity."archived_at", page."archived_at", asset."archived_at") as "archivedAt",
        coalesce(revision."storage_key", record."storage_key") as "storageKey",
        coalesce(revision."content_hash", record."content_hash") as "contentHash",
        coalesce(revision."size_bytes", record."size_bytes") as "contentSizeBytes",
        entity."id" as "entityId", entity."name" as "entityName",
        entity."description" as "entityDescription",
        entity."public_id" as "entityPublicId", entity."published_at" as "entityPublishedAt",
        entity."entity_type" as "entityType",
        coalesce(profile."self_entity_id" is not null, 0) as "isSelf",
        image."public_id" as "imagePublicId", image."published_at" as "imagePublishedAt",
        image."id" as "imageId", image."readable_id" as "imageReadableId",
        image."name" as "imageName", image."media_type" as "imageMediaType",
        image."extension" as "imageExtension", image."size_bytes" as "imageSizeBytes",
        image."source_created_at" as "imageSourceCreatedAt", image."created_at" as "imageCreatedAt", image."updated_at" as "imageUpdatedAt",
        page."id" as "pageId", revision."title" as "pageTitle",
        revision."excerpt" as "pageExcerpt", revision."revision_number" as "revisionNumber",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "pagePublicId", page."published_at" as "pagePublishedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        asset."id" as "assetId", asset."name" as "assetName",
        asset."public_id" as "assetPublicId", asset."published_at" as "assetPublishedAt",
        asset."media_type" as "mediaType", asset."extension" as "assetExtension",
        asset."size_bytes" as "assetSizeBytes", asset."source_created_at" as "assetSourceCreatedAt",
        record."public_id" as "recordPublicId", record."published_at" as "recordPublishedAt",
        record."title" as "recordTitle", record."provider" as "recordProvider",
        record."source_created_at" as "sourceCreatedAt", record."source_updated_at" as "sourceUpdatedAt",
        record."source_occurred_at" as "sourceOccurredAt",
        record."kind" as "recordKind", record."source_id" as "recordId",
        record."source_url" as "sourceUrl",
        case document."resource_type"
          when 'entity' then entity."created_at"
          when 'knowledge_page' then page."created_at"
          when 'record' then record."created_at"
          when 'collection' then collection."created_at"
          else asset."created_at"
        end as "createdAt",
        case document."resource_type"
          when 'entity' then entity."updated_at"
          when 'knowledge_page' then page."updated_at"
          when 'record' then record."updated_at"
          when 'collection' then collection."updated_at"
          else asset."updated_at"
        end as "updatedAt"
      from selected_document
      join "hypermedia_search_resource" document on document."id" = selected_document."id"
      left join "collections" collection
        on document."resource_type" = 'collection'
       and collection."owner_id" = document."owner_id"
       and collection."readable_id" = document."readable_id"
      left join "entity" entity
        on document."resource_type" = 'entity'
       and entity."owner_id" = document."owner_id"
       and entity."readable_id" = document."readable_id"
       and (${status} = 'archived') = (entity."archived_at" is not null)
      left join "knowledge_profile" profile
        on profile."owner_id" = entity."owner_id" and profile."self_entity_id" = entity."id"
      left join "asset" image
        on image."owner_id" = entity."owner_id" and image."id" = entity."image_asset_id"
       and image."archived_at" is null
      left join "knowledge_page" page
        on document."resource_type" = 'knowledge_page'
       and page."owner_id" = document."owner_id"
       and page."readable_id" = document."readable_id"
       and (${status} = 'archived') = (page."archived_at" is not null)
      left join "knowledge_page_revision" revision
        on revision."owner_id" = page."owner_id" and revision."id" = page."current_revision_id"
      left join "asset" asset
        on document."resource_type" = 'asset'
       and asset."owner_id" = document."owner_id"
       and asset."readable_id" = document."readable_id"
       and (${status} = 'archived') = (asset."archived_at" is not null)
      left join "record" record
        on document."resource_type" = 'record'
       and record."owner_id" = document."owner_id"
       and record."readable_id" = document."readable_id"
       and record."deleted_at" is null and ${status} = 'active'
      order by selected_document."relevance", document."resource_type", document."readable_id"
    `;
    const totalMatches = Number(rows[0]?.total ?? 0);
    if (rows.length === 0) {
      return { results: [], totalMatches, truncated: false };
    }
    const excerpts = await searchSnippets({
      expression,
      documents: this.snippetDocuments(rows),
    });
    return {
      results: Array.from(rows.entries(), ([index, row]) =>
        resultFrom({ row, excerpt: excerpts[index] ?? null }),
      ),
      totalMatches,
      truncated: totalMatches > boundedLimit,
    };
  }
}
