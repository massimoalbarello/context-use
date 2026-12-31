import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import { type Page, pageFrom } from '#backend/lib/pagination.ts';
import type { AssetSummary } from '#backend/models/assets/model.ts';
import type { ResourceMemberships } from '#backend/models/collections/membership.ts';
import {
  type Entity,
  type EntityType,
  type EntityTypeFilter,
  SELF_ENTITY_TYPE,
} from '#backend/models/entities/model.ts';
import { type ChangeContext, changedText } from '#backend/models/history/model.ts';
import type { KnowledgePageReference } from '#backend/models/knowledge-pages/model.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import type {
  ArchiveResult,
  ResourceStatus,
  UnarchiveResult,
} from '#backend/models/resource-archiving/model.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { entityFrom, entityTypeFrom } from '#backend/views/entities/entity-view.ts';
import { resourceMemberships } from '../collection-memberships.ts';
import { recordChange } from '../record-change.ts';
import { replaceSearchDocument } from '../search-index.ts';
import { retireInvalidPortraitReference } from './portrait-links.ts';

export type SetEntityImageResult =
  | { state: 'updated'; entity: Entity }
  | { state: 'not_found' }
  | { state: 'image_in_use' }
  | { state: 'image_not_public' };

type EntityLookup = { ownerId: string; readableId: string; includeArchived?: boolean };

export interface EntityRepositoryContract {
  create(input: {
    id: string;
    ownerId: string;
    readableId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
    createdAt: string;
    change: ChangeContext;
  }): Promise<{ state: 'created'; entity: Entity } | { state: 'readable_id_conflict' }>;
  list(input: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    entityType?: EntityTypeFilter;
  }): Promise<Page<Entity>>;
  images(input: {
    ownerId: string;
    entityReadableId: string;
    offset: number;
    limit: number;
  }): Promise<AssetSummary[]>;
  find(input: EntityLookup): Promise<Entity | null>;
  detail(input: EntityLookup): Promise<(Entity & ResourceMemberships) | null>;
  update(input: {
    ownerId: string;
    readableId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<Entity | null>;
  setImage(input: {
    ownerId: string;
    readableId: string;
    assetId: string;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<SetEntityImageResult>;
  removeImage(input: {
    ownerId: string;
    readableId: string;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<Entity | null>;
  unarchive(input: {
    ownerId: string;
    readableId: string;
    change: ChangeContext;
    unarchivedAt: string;
  }): Promise<UnarchiveResult>;
  archive(input: {
    ownerId: string;
    readableId: string;
    archivedAt: string;
    change: ChangeContext;
  }): Promise<ArchiveResult<KnowledgePageReference> | { state: 'self_entity' }>;
}

export class EntitiesRepository implements EntityRepositoryContract {
  private readonly sql: TypedSQL<Queries>;

  constructor(sql: SQL) {
    this.sql = withTypes<Queries>(sql);
  }

  create(input: {
    id: string;
    ownerId: string;
    readableId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
    createdAt: string;
    change: ChangeContext;
  }): Promise<{ state: 'created'; entity: Entity } | { state: 'readable_id_conflict' }> {
    return this.sql.begin(async (db) => {
      const rows = await db.CreateEntity`
        /* @notNull id readableId name description createdAt updatedAt */
        /* @type isSelf number */
        insert into "entity"
          ("id", "owner_id", "readable_id", "name", "description", "entity_type", "created_at", "updated_at")
        values
           (${input.id}, ${input.ownerId}, ${input.readableId}, ${input.name}, ${input.description}, ${input.entityType ?? null},
           ${input.createdAt}, ${input.createdAt})
        on conflict ("owner_id", "readable_id") do nothing
        returning "id", "readable_id" as "readableId", "name", "description", "entity_type" as "entityType",
          "public_id" as "publicId", "published_at" as "publishedAt",
          0 as "isSelf", "created_at" as "createdAt", "updated_at" as "updatedAt"
      `;
      const entity = rows[0];
      if (!entity) {
        return { state: 'readable_id_conflict' } as const;
      }
      await replaceSearchDocument({
        db,
        ownerId: input.ownerId,
        resourceType: 'entity',
        readableId: input.readableId,
        label: input.name,
        summary: input.description,
      });
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'entity',
        readableId: input.readableId,
        name: input.name,
        action: 'created',
        details: [input.description],
        createdAt: input.createdAt,
      });
      return {
        state: 'created' as const,
        entity: {
          ...entity,
          archivedAt: null,
          entityType: entityTypeFrom(entity.entityType),
          isSelf: Boolean(entity.isSelf),
          image: null,
        },
      };
    });
  }

  async list({
    ownerId,
    limit,
    offset,
    status = 'active',
    visibility = 'all',
    entityType = 'all',
  }: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    entityType?: EntityTypeFilter;
  }) {
    const rowsPromise = this.sql.ListEntities`
      /* @notNull id readableId name description createdAt updatedAt */
      /* @type isSelf number */
      select entity."id", entity."readable_id" as "readableId", entity."name",
        entity."description", entity."entity_type" as "entityType",
        entity."public_id" as "publicId", entity."published_at" as "publishedAt", entity."archived_at" as "archivedAt",
        profile."self_entity_id" is not null as "isSelf",
        entity."created_at" as "createdAt", entity."updated_at" as "updatedAt",
        image."public_id" as "imagePublicId", image."published_at" as "imagePublishedAt",
        image."id" as "imageId", image."readable_id" as "imageReadableId",
        image."name" as "imageName", image."media_type" as "imageMediaType",
        image."extension" as "imageExtension", image."size_bytes" as "imageSizeBytes",
        image."source_created_at" as "imageSourceCreatedAt", image."created_at" as "imageCreatedAt", image."updated_at" as "imageUpdatedAt"
      from "entity" entity
      left join "knowledge_profile" profile
       on profile."owner_id" = entity."owner_id"
       and profile."self_entity_id" = entity."id"
      left join "asset" image
        on image."owner_id" = entity."owner_id"
       and image."id" = entity."image_asset_id"
       and image."archived_at" is null
      where entity."owner_id" = ${ownerId}
        and (${status} = 'archived') = (entity."archived_at" is not null)
        and (${visibility} = 'all' or (${visibility} = 'public') = (entity."published_at" is not null))
        and (${entityType} = 'all' or entity."entity_type" = ${entityType}
          or (${entityType} = 'untyped' and entity."entity_type" is null))
      order by entity."updated_at" desc, entity."readable_id"
      limit ${limit} offset ${offset}
    `;
    const countsPromise = this.sql.CountEntities`
      /* @notNull total */
      select count(*) as "total" from "entity"
      where "owner_id" = ${ownerId} and (${status} = 'archived') = ("archived_at" is not null)
        and (${visibility} = 'all' or (${visibility} = 'public') = (entity."published_at" is not null))
        and (${entityType} = 'all' or "entity_type" = ${entityType}
          or (${entityType} = 'untyped' and "entity_type" is null))
    `;
    const [rows, counts] = await Promise.all([rowsPromise, countsPromise]);
    return pageFrom({
      items: rows.map(entityFrom),
      total: Number(counts[0]?.total ?? 0),
      offset,
    });
  }

  async images(input: Parameters<EntityRepositoryContract['images']>[0]) {
    const rows = await this.sql.ListPersonImages`
      /* @notNull id readableId name mediaType sizeBytes createdAt updatedAt */
      with person as (
        select "id", "owner_id", "image_asset_id" from "entity"
        where "owner_id" = ${input.ownerId} and "readable_id" = ${input.entityReadableId}
          and "archived_at" is null and "entity_type" = 'person'
      ), image_ids as (
        select "image_asset_id" as "id" from person where "image_asset_id" is not null
        union
        select link."asset_id" as "id" from "asset_depicts_entity" link
        join person on person."id" = link."entity_id" and person."owner_id" = link."owner_id"
      )
      select asset."id", asset."readable_id" as "readableId", asset."name",
        asset."public_id" as "publicId", asset."published_at" as "publishedAt", asset."archived_at" as "archivedAt",
        asset."media_type" as "mediaType", asset."extension", asset."size_bytes" as "sizeBytes", asset."source_created_at" as "sourceCreatedAt", asset."created_at" as "createdAt", asset."updated_at" as "updatedAt"
      from image_ids join "asset" asset on asset."id" = image_ids."id"
      where asset."owner_id" = ${input.ownerId} and asset."archived_at" is null
      order by coalesce(asset."source_created_at", asset."created_at") desc, asset."readable_id" limit ${input.limit} offset ${input.offset}
    `;
    return rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) }));
  }

  find(input: EntityLookup) {
    return this.findWith({ ...input, db: this.sql });
  }

  async detail(input: EntityLookup) {
    const row = await this.findRow({ ...input, db: this.sql });
    if (!row) {
      return null;
    }
    return {
      ...row.entity,
      ...(await resourceMemberships({
        db: this.sql,
        ownerId: input.ownerId,
        raw: row.collections,
      })),
    };
  }

  private async findWith(input: EntityLookup & { db: TypedSQL<Queries> }) {
    return (await this.findRow(input))?.entity ?? null;
  }

  private async findRow({
    db,
    ownerId,
    readableId,
    includeArchived = false,
  }: EntityLookup & { db: TypedSQL<Queries> }) {
    const rows = await db.FindEntity`
      /* @notNull id readableId name description createdAt updatedAt */
      /* @type isSelf number */
      select entity."id", entity."readable_id" as "readableId", entity."name", entity."collections",
        entity."description", entity."entity_type" as "entityType",
        entity."public_id" as "publicId", entity."published_at" as "publishedAt", entity."archived_at" as "archivedAt",
        profile."self_entity_id" is not null as "isSelf",
        entity."created_at" as "createdAt", entity."updated_at" as "updatedAt",
        image."public_id" as "imagePublicId", image."published_at" as "imagePublishedAt",
        image."id" as "imageId", image."readable_id" as "imageReadableId",
        image."name" as "imageName", image."media_type" as "imageMediaType",
        image."extension" as "imageExtension", image."size_bytes" as "imageSizeBytes",
        image."source_created_at" as "imageSourceCreatedAt", image."created_at" as "imageCreatedAt", image."updated_at" as "imageUpdatedAt"
      from "entity" entity
      left join "knowledge_profile" profile
        on profile."owner_id" = entity."owner_id" and profile."self_entity_id" = entity."id"
      left join "asset" image
        on image."owner_id" = entity."owner_id" and image."id" = entity."image_asset_id"
       and image."archived_at" is null
      where entity."owner_id" = ${ownerId} and entity."readable_id" = ${readableId}
        and (${includeArchived} or entity."archived_at" is null)
    `;
    if (!rows[0]) {
      return null;
    }
    const { collections, ...identity } = rows[0];
    return { entity: entityFrom(identity), collections };
  }

  update({
    ownerId,
    readableId,
    name,
    description,
    entityType,
    updatedAt,
    change,
  }: {
    ownerId: string;
    readableId: string;
    name: string;
    description: string;
    entityType?: EntityType | null;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<Entity | null> {
    return this.sql.begin(async (db) => {
      const previous = await this.findWith({ db, ownerId, readableId });
      const rows = await db.UpdateEntityIdentity`
        /* @notNull id */
        update "entity"
        set "name" = ${name}, "description" = ${description}, "updated_at" = ${updatedAt},
          "entity_type" = case
            when exists (
              select 1 from "knowledge_profile" profile
              where profile."owner_id" = "entity"."owner_id" and profile."self_entity_id" = "entity"."id"
            ) then ${SELF_ENTITY_TYPE}
            when ${entityType === undefined} then "entity_type"
            else ${entityType ?? null}
          end
        where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
          and "archived_at" is null
        returning "id"
      `;
      if (!rows[0]) {
        return null;
      }
      if (entityType !== undefined) {
        await retireInvalidPortraitReference({ db, ownerId, entityId: rows[0].id });
      }
      await replaceSearchDocument({
        db,
        ownerId,
        resourceType: 'entity',
        readableId,
        label: name,
        summary: description,
      });
      const entity = await this.findWith({ db, ownerId, readableId });
      if (entity && previous) {
        const details = [
          ...changedText({ label: 'Name', before: previous.name, after: entity.name }),
          ...changedText({
            label: 'Description',
            before: previous.description,
            after: entity.description,
          }),
          ...changedText({ label: 'Type', before: previous.entityType, after: entity.entityType }),
        ];
        if (details.length) {
          await recordChange({
            db,
            ownerId,
            change,
            resourceType: 'entity',
            readableId,
            name: entity.name,
            action: 'updated',
            details,
            createdAt: updatedAt,
          });
        }
      }
      return entity;
    });
  }

  setImage({
    ownerId,
    readableId,
    assetId,
    updatedAt,
    change,
  }: {
    ownerId: string;
    readableId: string;
    assetId: string;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<SetEntityImageResult> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindEntityImagePublicationTarget`
        /* @type entityIsPublic number */
        /* @type assetIsPublic number */
        select (entity."published_at" is not null) as "entityIsPublic", (asset."published_at" is not null) as "assetIsPublic"
        from "entity" entity
        join "asset" asset on asset."owner_id" = entity."owner_id" and asset."id" = ${assetId}
        where entity."owner_id" = ${ownerId} and entity."readable_id" = ${readableId}
          and entity."archived_at" is null and asset."archived_at" is null
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' } as const;
      }
      if (target.entityIsPublic && !target.assetIsPublic) {
        return { state: 'image_not_public' } as const;
      }
      const previous = await this.findWith({ db, ownerId, readableId });
      const rows = await db.SetEntityImage`
        /* @notNull entityId */
        update "entity" as entity
        set "image_asset_id" = ${assetId}, "updated_at" = ${updatedAt}
        where entity."owner_id" = ${ownerId} and entity."readable_id" = ${readableId}
          and entity."archived_at" is null
          and exists (
            select 1 from "asset"
            where "owner_id" = entity."owner_id" and "id" = ${assetId}
              and "archived_at" is null
          )
          and not exists (
            select 1 from "entity" assignment
            where assignment."owner_id" = entity."owner_id"
              and assignment."image_asset_id" = ${assetId}
              and assignment."id" <> entity."id"
          )
        returning "id" as "entityId"
      `;
      if (!rows[0]) {
        return { state: 'image_in_use' } as const;
      }
      await retireInvalidPortraitReference({ db, ownerId, entityId: rows[0].entityId });
      const entity = await this.findWith({ db, ownerId, readableId });
      if (entity && previous?.image?.readableId !== entity.image?.readableId) {
        await recordChange({
          db,
          ownerId,
          change,
          resourceType: 'entity',
          readableId,
          name: entity.name,
          action: 'updated',
          details: changedText({
            label: 'Image',
            before: previous?.image?.name ?? null,
            after: entity.image?.name ?? null,
          }),
          createdAt: updatedAt,
        });
      }
      return entity ? { state: 'updated' as const, entity } : { state: 'not_found' as const };
    });
  }

  removeImage({
    ownerId,
    readableId,
    updatedAt,
    change,
  }: {
    ownerId: string;
    readableId: string;
    updatedAt: string;
    change: ChangeContext;
  }): Promise<Entity | null> {
    return this.sql.begin(async (db) => {
      const previous = await this.findWith({ db, ownerId, readableId });
      const targets = await db.RemoveEntityImage`
        /* @notNull id */
        update "entity"
        set "image_asset_id" = null, "updated_at" = ${updatedAt}
        where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
          and "archived_at" is null
        returning "id"
      `;
      if (!targets[0]) {
        return null;
      }
      await retireInvalidPortraitReference({ db, ownerId, entityId: targets[0].id });
      if (previous?.image) {
        await recordChange({
          db,
          ownerId,
          change,
          resourceType: 'entity',
          readableId,
          name: previous.name,
          action: 'updated',
          details: [`Removed image “${previous.image.name}”`],
          createdAt: updatedAt,
        });
      }
      return this.findWith({ db, ownerId, readableId });
    });
  }

  unarchive(input: {
    ownerId: string;
    readableId: string;
    change: ChangeContext;
    unarchivedAt: string;
  }): Promise<UnarchiveResult> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindEntityUnarchiveTarget`
        /* @notNull id name */
        select resource."id", resource."name", resource."archived_at" as "archivedAt", resource."image_asset_id" as "imageAssetId" from "entity" resource
        where resource."owner_id" = ${input.ownerId} and resource."readable_id" = ${input.readableId}
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' };
      }
      if (!target.archivedAt) {
        return { state: 'unarchived' };
      }
      const blockers = await db.FindEntityUnarchiveBlockers`
        /* @notNull resourceType readableId name */
        /* @type resourceType 'asset' */
        select 'asset' as "resourceType", "readable_id" as "readableId", "name" from "asset"
        where "owner_id" = ${input.ownerId} and "id" = ${target.imageAssetId} and "archived_at" is not null
      `;
      if (blockers.length) {
        return { state: 'dependencies_archived', blockers };
      }
      await db`update "entity" set "archived_at" = null where "owner_id" = ${input.ownerId} and "id" = ${target.id}`;
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'entity',
        readableId: input.readableId,
        name: target.name,
        action: 'unarchived',
        details: [],
        createdAt: input.unarchivedAt,
      });
      return { state: 'unarchived' };
    });
  }

  archive({
    ownerId,
    readableId,
    archivedAt,
    change,
  }: {
    ownerId: string;
    readableId: string;
    archivedAt: string;
    change: ChangeContext;
  }): Promise<ArchiveResult<KnowledgePageReference> | { state: 'self_entity' }> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindEntityArchiveTarget`
        /* @notNull id */
        /* @type isSelf number */
        select entity."id", entity."archived_at" as "archivedAt", exists(
          select 1 from "knowledge_profile"
          where "owner_id" = ${ownerId} and "self_entity_id" = entity."id"
        ) as "isSelf", entity."published_at" as "publishedAt"
        from "entity" entity
        where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' } as const;
      }
      if (target.isSelf) {
        return { state: 'self_entity' } as const;
      }
      if (target.archivedAt) {
        return { state: 'archived' } as const;
      }
      if (target.publishedAt) {
        return { state: 'resource_published' } as const;
      }
      const blockers = await this.listActiveMentioningPages({
        db,
        ownerId,
        entityId: target.id,
      });
      if (blockers.length > 0) {
        return { state: 'resource_in_use' as const, blockers };
      }
      const previous = await this.findWith({ db, ownerId, readableId });
      await db`
        update "entity"
        set "archived_at" = ${archivedAt}
        where "owner_id" = ${ownerId} and "id" = ${target.id}
      `;
      await retireInvalidPortraitReference({ db, ownerId, entityId: target.id });
      if (previous) {
        await recordChange({
          db,
          ownerId,
          change,
          resourceType: 'entity',
          readableId,
          name: previous.name,
          action: 'archived',
          details: [previous.description],
          createdAt: archivedAt,
        });
      }
      return { state: 'archived' } as const;
    });
  }

  private async listActiveMentioningPages({
    db,
    ownerId,
    entityId,
  }: {
    db: TypedSQL<Queries>;
    ownerId: string;
    entityId: string;
  }): Promise<KnowledgePageReference[]> {
    const rows = await db.ListActiveEntityMentioningPages`
      /* @notNull id readableId revisionNumber title excerpt createdAt updatedAt */
      select referring_page."id", referring_page."readable_id" as "readableId",
        current_referring_revision."revision_number" as "revisionNumber",
        current_referring_revision."title", current_referring_revision."excerpt",
        current_referring_revision."temporal_coverage" as "temporalCoverage",
        referring_page."public_id" as "publicId", referring_page."published_at" as "publishedAt", referring_page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = referring_page."published_revision_id"
            and published_revision."owner_id" = referring_page."owner_id"
            and published_revision."page_id" = referring_page."id") as "publishedRevisionNumber",
        referring_page."created_at" as "createdAt", referring_page."updated_at" as "updatedAt"
      from "knowledge_page_entity_mention" inbound_mention
      join "knowledge_page_revision" current_referring_revision
        on current_referring_revision."id" = inbound_mention."source_revision_id"
       and current_referring_revision."owner_id" = inbound_mention."owner_id"
      join "knowledge_page" referring_page
        on referring_page."id" = current_referring_revision."page_id"
       and referring_page."owner_id" = inbound_mention."owner_id"
       and referring_page."current_revision_id" = current_referring_revision."id"
       and referring_page."archived_at" is null
      where inbound_mention."owner_id" = ${ownerId}
        and inbound_mention."target_entity_id" = ${entityId}
      order by current_referring_revision."title", referring_page."readable_id"
    `;
    return rows.map((page) => ({
      page: { ...page, revisionNumber: Number(page.revisionNumber) },
      fragment: null,
    }));
  }
}
