import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import { type Page, pageFrom } from '#backend/lib/pagination.ts';
import type { Asset, AssetSummary, AssetUsage, StoredAsset } from '#backend/models/assets/model.ts';
import type { ResourceMemberships } from '#backend/models/collections/membership.ts';
import type { ChangeContext } from '#backend/models/history/model.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import type {
  ArchiveResult,
  ResourceStatus,
  UnarchiveResult,
} from '#backend/models/resource-archiving/model.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { entityTypeFrom } from '#backend/views/entities/entity-view.ts';
import { resourceMemberships } from '../collection-memberships.ts';
import { recordChange } from '../record-change.ts';
import { replaceSearchDocument } from '../search-index.ts';

export interface AssetsRepositoryContract {
  create(
    input: Omit<StoredAsset, 'publicId' | 'publishedAt' | 'archivedAt'> & { change: ChangeContext },
  ): Promise<{ state: 'created'; asset: StoredAsset } | { state: 'readable_id_conflict' }>;
  list(input: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    kind?: 'entity_image';
  }): Promise<Page<AssetSummary>>;
  find(input: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<(StoredAsset & ResourceMemberships) | null>;
  detail(input: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<Asset | null>;
  updateName(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    name: string;
    updatedAt: string;
  }): Promise<Asset | null>;
  unarchive(input: {
    ownerId: string;
    readableId: string;
    change: ChangeContext;
    unarchivedAt: string;
  }): Promise<UnarchiveResult>;
  archive(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    archivedAt: string;
  }): Promise<ArchiveResult<AssetUsage>>;
}

type AssetRow = Queries['CreateAsset'];

type AssetSummaryRow = Queries['ListAssets'];

function storedAssetFrom(row: AssetRow): StoredAsset {
  return { ...row, sizeBytes: Number(row.sizeBytes) };
}

function assetSummaryFrom(row: AssetSummaryRow): AssetSummary {
  return { ...row, sizeBytes: Number(row.sizeBytes) };
}

export class AssetsRepository implements AssetsRepositoryContract {
  private readonly sql: TypedSQL<Queries>;

  constructor(sql: SQL) {
    this.sql = withTypes<Queries>(sql);
  }

  create(
    input: Omit<StoredAsset, 'publicId' | 'publishedAt' | 'archivedAt'> & { change: ChangeContext },
  ) {
    return this.sql.begin(async (db) => {
      const rows = await db.CreateAsset`
        /* @notNull id ownerId readableId name mediaType sizeBytes storageKey contentHash createdAt updatedAt */
        insert into "asset"
          ("id", "owner_id", "readable_id", "name", "media_type", "extension", "size_bytes",
           "content_hash", "storage_key", "source_created_at", "created_at", "updated_at")
        values
          (${input.id}, ${input.ownerId}, ${input.readableId}, ${input.name}, ${input.mediaType},
           ${input.extension}, ${input.sizeBytes}, ${input.contentHash}, ${input.storageKey},
           ${input.sourceCreatedAt}, ${input.createdAt}, ${input.updatedAt})
        on conflict ("owner_id", "readable_id") do nothing
        returning "id", "owner_id" as "ownerId", "readable_id" as "readableId", "name",
          "public_id" as "publicId", "published_at" as "publishedAt", "archived_at" as "archivedAt",
          "media_type" as "mediaType", "extension", "size_bytes" as "sizeBytes",
          "storage_key" as "storageKey", "content_hash" as "contentHash",
          "source_created_at" as "sourceCreatedAt", "created_at" as "createdAt", "updated_at" as "updatedAt"
      `;
      if (!rows[0]) {
        return { state: 'readable_id_conflict' } as const;
      }
      await replaceSearchDocument({
        db,
        ownerId: input.ownerId,
        resourceType: 'asset',
        readableId: input.readableId,
        label: input.name,
        metadata: [input.mediaType, input.extension].filter(Boolean).join(' '),
      });
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'asset',
        readableId: input.readableId,
        name: input.name,
        action: 'created',
        details: [`${input.mediaType} · ${input.sizeBytes} bytes`],
        createdAt: input.createdAt,
      });
      return { state: 'created' as const, asset: storedAssetFrom(rows[0]) };
    });
  }

  async list({
    ownerId,
    limit,
    offset,
    status = 'active',
    visibility = 'all',
    kind,
  }: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    kind?: 'entity_image';
  }) {
    const normalizedKind = kind ?? null;
    const rowsPromise = this.sql.ListAssets`
      /* @notNull id readableId name mediaType sizeBytes createdAt updatedAt */
      select "id", "readable_id" as "readableId", "name", "public_id" as "publicId", "published_at" as "publishedAt", "archived_at" as "archivedAt",
        "media_type" as "mediaType",
        "extension", "size_bytes" as "sizeBytes", "source_created_at" as "sourceCreatedAt", "created_at" as "createdAt",
        "updated_at" as "updatedAt"
      from "asset"
      where "owner_id" = ${ownerId} and (${status} = 'archived') = ("archived_at" is not null)
        and (${visibility} = 'all' or (${visibility} = 'public') = (asset."published_at" is not null))
        and (${normalizedKind} is null or (
          "media_type" like 'image/%'
          and not exists (
            select 1 from "entity"
            where "entity"."owner_id" = "asset"."owner_id"
              and "entity"."image_asset_id" = "asset"."id"
          )
        ))
      order by coalesce("source_created_at", "updated_at") desc, "id" desc limit ${limit} offset ${offset}
    `;
    const countsPromise = this.sql.CountAssets`
      /* @notNull total */
      select count(*) as "total" from "asset"
      where "owner_id" = ${ownerId} and (${status} = 'archived') = ("archived_at" is not null)
        and (${visibility} = 'all' or (${visibility} = 'public') = (asset."published_at" is not null))
        and (${normalizedKind} is null or (
          "media_type" like 'image/%'
          and not exists (
            select 1 from "entity"
            where "entity"."owner_id" = "asset"."owner_id"
              and "entity"."image_asset_id" = "asset"."id"
          )
        ))
    `;
    const [rows, counts] = await Promise.all([rowsPromise, countsPromise]);
    return pageFrom({
      items: rows.map(assetSummaryFrom),
      total: Number(counts[0]?.total ?? 0),
      offset,
    });
  }

  async find({
    ownerId,
    readableId,
    includeArchived = false,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }) {
    const rows = await this.sql.FindAsset`
      /* @notNull id ownerId readableId name mediaType sizeBytes storageKey contentHash createdAt updatedAt */
      select "id", "owner_id" as "ownerId", "readable_id" as "readableId", "name","collections",
        "public_id" as "publicId", "published_at" as "publishedAt", "archived_at" as "archivedAt",
        "media_type" as "mediaType", "extension", "size_bytes" as "sizeBytes",
        "storage_key" as "storageKey", "content_hash" as "contentHash",
        "source_created_at" as "sourceCreatedAt", "created_at" as "createdAt", "updated_at" as "updatedAt"
      from "asset"
      where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
        and (${includeArchived} or "archived_at" is null)
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      ...storedAssetFrom(row),
      ...(await resourceMemberships({ db: this.sql, ownerId, raw: row.collections })),
    };
  }

  async detail({
    ownerId,
    readableId,
    includeArchived,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<Asset | null> {
    const asset = await this.find({ ownerId, readableId, includeArchived });
    if (!asset) {
      return null;
    }
    return {
      ...this.summary(asset),
      collections: asset.collections,
      collectionDefinitions: asset.collectionDefinitions,
      depicts: await this.depicts({ db: this.sql, ownerId, assetId: asset.id }),
      usages: await this.listActiveUsages({
        db: this.sql,
        ownerId,
        assetId: asset.id,
      }),
    };
  }

  updateName(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    name: string;
    updatedAt: string;
  }) {
    return this.sql.begin(async (db) => {
      const previous = await db.FindAssetChangeName`
        select "name" from "asset" where "owner_id" = ${input.ownerId} and "readable_id" = ${input.readableId} and "archived_at" is null
      `;
      const rows = await db.UpdateAssetName`
        /* @notNull id ownerId readableId name mediaType sizeBytes storageKey contentHash createdAt updatedAt */
        update "asset" set "name" = ${input.name}, "updated_at" = ${input.updatedAt}
        where "owner_id" = ${input.ownerId} and "readable_id" = ${input.readableId}
          and "archived_at" is null
        returning "id", "owner_id" as "ownerId", "readable_id" as "readableId", "name","collections",
          "public_id" as "publicId", "published_at" as "publishedAt", "archived_at" as "archivedAt",
          "media_type" as "mediaType", "extension", "size_bytes" as "sizeBytes",
          "storage_key" as "storageKey", "content_hash" as "contentHash",
          "source_created_at" as "sourceCreatedAt", "created_at" as "createdAt", "updated_at" as "updatedAt"
      `;
      if (!rows[0]) {
        return null;
      }
      await replaceSearchDocument({
        db,
        ownerId: input.ownerId,
        resourceType: 'asset',
        readableId: input.readableId,
        label: input.name,
        metadata: [rows[0].mediaType, rows[0].extension].filter(Boolean).join(' '),
      });
      if (previous[0] && previous[0].name !== input.name) {
        await recordChange({
          db,
          ownerId: input.ownerId,
          change: input.change,
          resourceType: 'asset',
          readableId: input.readableId,
          name: input.name,
          action: 'updated',
          details: [`Name: “${previous[0].name}” → “${input.name}”`],
          createdAt: input.updatedAt,
        });
      }
      const asset = storedAssetFrom(rows[0]);
      return {
        ...this.summary(asset),
        ...(await resourceMemberships({ db, ownerId: input.ownerId, raw: rows[0].collections })),
        depicts: await this.depicts({ db, ownerId: input.ownerId, assetId: asset.id }),
        usages: await this.listActiveUsages({
          db,
          ownerId: input.ownerId,
          assetId: asset.id,
        }),
      };
    });
  }

  unarchive(input: {
    ownerId: string;
    readableId: string;
    change: ChangeContext;
    unarchivedAt: string;
  }): Promise<UnarchiveResult> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindAssetUnarchiveTarget`
        /* @notNull id name */
        select resource."id", resource."name", resource."archived_at" as "archivedAt" from "asset" resource
        where resource."owner_id" = ${input.ownerId} and resource."readable_id" = ${input.readableId}
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' };
      }
      if (!target.archivedAt) {
        return { state: 'unarchived' };
      }

      await db`update "asset" set "archived_at" = null where "owner_id" = ${input.ownerId} and "id" = ${target.id}`;
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'asset',
        readableId: input.readableId,
        name: target.name,
        action: 'unarchived',
        details: [],
        createdAt: input.unarchivedAt,
      });
      return { state: 'unarchived' };
    });
  }

  archive(input: {
    change: ChangeContext;
    ownerId: string;
    readableId: string;
    archivedAt: string;
  }): Promise<ArchiveResult<AssetUsage>> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindAssetArchiveTarget`
        /* @notNull id */
        select "id", "name", "archived_at" as "archivedAt", asset."published_at" as "publishedAt" from "asset" asset
        where "owner_id" = ${input.ownerId} and "readable_id" = ${input.readableId}
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' } as const;
      }
      if (target.archivedAt) {
        return { state: 'archived' } as const;
      }
      if (target.publishedAt) {
        return { state: 'resource_published' } as const;
      }
      const blockers = await this.listActiveUsages({
        db,
        ownerId: input.ownerId,
        assetId: target.id,
      });
      if (blockers.length > 0) {
        return { state: 'resource_in_use' as const, blockers };
      }
      await db`
        update "asset" set "archived_at" = ${input.archivedAt}
        where "owner_id" = ${input.ownerId} and "id" = ${target.id}
      `;
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'asset',
        readableId: input.readableId,
        name: target.name,
        action: 'archived',
        details: [],
        createdAt: input.archivedAt,
      });
      return { state: 'archived' } as const;
    });
  }

  private async depicts({
    db,
    ownerId,
    assetId,
  }: {
    db: TypedSQL<Queries>;
    ownerId: string;
    assetId: string;
  }): Promise<Asset['depicts']> {
    const rows = await db.ListAssetDepictedPeople`
      /* @notNull id readableId name description source */
      /* @type isSelf number */
      /* @type source 'detected' | 'confirmed' */
      select entity."id", entity."readable_id" as "readableId", entity."name", entity."description",
        entity."entity_type" as "entityType",
        entity."public_id" as "publicId", entity."published_at" as "publishedAt", entity."archived_at" as "archivedAt",
        profile."self_entity_id" is not null as "isSelf",
        case when max(link."source" = 'confirmed') then 'confirmed' else 'detected' end as "source"
      from "asset_depicts_entity" link
      join "entity" entity on entity."id" = link."entity_id" and entity."owner_id" = link."owner_id"
      left join "knowledge_profile" profile on profile."owner_id" = entity."owner_id" and profile."self_entity_id" = entity."id"
      where link."owner_id" = ${ownerId} and link."asset_id" = ${assetId}
        and entity."archived_at" is null and entity."entity_type" = 'person'
      group by entity."id"
      order by entity."name" collate nocase, entity."readable_id"
    `;
    return rows.map(({ source, ...entity }) => ({
      source,
      entity: {
        ...entity,
        entityType: entityTypeFrom(entity.entityType),
        isSelf: Boolean(entity.isSelf),
      },
    }));
  }

  private summary(asset: StoredAsset): AssetSummary {
    const {
      ownerId: _ownerId,
      storageKey: _storageKey,
      contentHash: _contentHash,
      ...summary
    } = asset;
    return summary;
  }

  private async listActiveUsages({
    db,
    ownerId,
    assetId,
  }: {
    db: TypedSQL<Queries>;
    ownerId: string;
    assetId: string;
  }): Promise<AssetUsage[]> {
    const pageRows = await db.ListActivePageAssetUsages`
      /* @notNull id readableId title excerpt revisionNumber createdAt updatedAt */
      /* @type presentation 'embed' | 'attachment' */
      select page."id", page."readable_id" as "readableId", revision."title",
        revision."excerpt", revision."revision_number" as "revisionNumber",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        page."created_at" as "createdAt", page."updated_at" as "updatedAt", usage."presentation"
      from "knowledge_page_asset_usage" usage
      join "knowledge_page" page
        on page."current_revision_id" = usage."source_revision_id"
       and page."owner_id" = usage."owner_id"
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where usage."owner_id" = ${ownerId} and usage."target_asset_id" = ${assetId}
        and page."archived_at" is null
      order by revision."title", page."readable_id", usage."presentation"
    `;
    const entityRows = await db.ListActiveEntityImageAssetUsages`
      /* @notNull id readableId name description */
      /* @type isSelf number */
      select entity."id", entity."readable_id" as "readableId", entity."name",
        entity."description", entity."entity_type" as "entityType",
        entity."public_id" as "publicId", entity."published_at" as "publishedAt", entity."archived_at" as "archivedAt",
        profile."self_entity_id" is not null as "isSelf"
      from "entity" entity
      left join "knowledge_profile" profile
        on profile."owner_id" = entity."owner_id" and profile."self_entity_id" = entity."id"
      where entity."owner_id" = ${ownerId} and entity."image_asset_id" = ${assetId}
        and entity."archived_at" is null
      order by entity."name" collate nocase, entity."readable_id"
    `;
    const recordRows = await db.ListActiveRecordAssetUsages`
      /* @notNull readableId title provider kind */
      /* @type presentation 'embed' | 'attachment' */
      select record."readable_id" as "readableId", record."title", record."provider", record."kind", usage."presentation"
      from "record_asset_usage" usage join "record" record
        on record."owner_id" = usage."owner_id" and record."readable_id" = usage."source_record_readable_id"
      where usage."owner_id" = ${ownerId} and usage."target_asset_id" = ${assetId} and record."deleted_at" is null
      order by record."title", record."readable_id", usage."presentation"
    `;
    return [
      ...recordRows.map(({ presentation, provider, kind, ...record }) => ({
        kind: 'record' as const,
        record: { ...record, source: { provider, kind } },
        presentation,
      })),
      ...pageRows.map(({ presentation, ...page }) => ({
        kind: 'page' as const,
        page: { ...page, revisionNumber: Number(page.revisionNumber) },
        presentation,
      })),
      ...entityRows.map((entity) => ({
        kind: 'entity_image' as const,
        entity: {
          ...entity,
          entityType: entityTypeFrom(entity.entityType),
          isSelf: Boolean(entity.isSelf),
        },
      })),
    ];
  }
}
