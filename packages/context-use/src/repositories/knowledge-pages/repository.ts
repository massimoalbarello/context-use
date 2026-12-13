import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import { type Page, pageFrom } from '#backend/lib/pagination.ts';
import type {
  CollectionsPatch,
  MembershipError,
  ResourceCollections,
} from '#backend/models/collections/membership.ts';
import type { Collection } from '#backend/models/collections/model.ts';
import type { Entity } from '#backend/models/entities/model.ts';
import { type ChangeContext, changedText } from '#backend/models/history/model.ts';
import type {
  KnowledgePageAssetUsage,
  KnowledgePageIntervalFilter,
  KnowledgePageLinkSet,
  KnowledgePageRecordReference,
  KnowledgePageReference,
  KnowledgePageRevisionActor,
  KnowledgePageRevisionSummary,
  KnowledgePageSummary,
  StoredKnowledgePage,
  StoredKnowledgePageRevision,
} from '#backend/models/knowledge-pages/model.ts';
import type {
  ParsedTemporalCoverage,
  TemporalBounds,
} from '#backend/models/knowledge-pages/temporal-coverage.ts';
import type { PublicationVisibility } from '#backend/models/publications/model.ts';
import type {
  ArchiveResult,
  ResourceStatus,
  UnarchiveResult,
} from '#backend/models/resource-archiving/model.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { entityFrom } from '#backend/views/entities/entity-view.ts';
import { collectionDefinitions, prepareMemberships } from '../collection-memberships.ts';
import { recordChange } from '../record-change.ts';
import { replaceSearchDocument } from '../search-index.ts';
import { type MembershipUpdate, saveMemberships } from './collections.ts';
import { prunePageRevisions } from './revision-retention.ts';

export interface KnowledgePagesRepositoryContract {
  pendingRevisionDeletions(input: {
    ownerId: string;
    pageId: string;
    afterStorageKey: string;
    limit: number;
  }): Promise<string[]>;
  completeRevisionDeletion(input: {
    ownerId: string;
    pageId: string;
    storageKey: string;
  }): Promise<void>;
  revisionsByNumber(input: {
    ownerId: string;
    readableId: string;
    revisionNumbers: number[];
  }): Promise<StoredKnowledgePageRevision[]>;
  create(input: {
    pageId: string;
    revisionId: string;
    ownerId: string;
    readableId: string;
    title: string;
    excerpt: string;
    searchableText: string;
    temporalCoverage: ParsedTemporalCoverage | null;
    storageKey: string;
    contentHash: string;
    sizeBytes: number;
    links: KnowledgePageLinkSet;
    actor: KnowledgePageRevisionActor;
    message: string;
    createdAt: string;
  }): Promise<
    | { state: 'created'; page: StoredKnowledgePage }
    | { state: 'readable_id_conflict' }
    | { state: 'link_target_not_found'; target: string }
  >;
  updateCollections(
    input: MembershipUpdate,
  ): Promise<
    | MembershipError
    | { state: 'not_found' }
    | { state: 'revision_conflict'; currentRevisionNumber: number }
    | { state: 'saved' }
  >;
  update(input: {
    collections?: CollectionsPatch;
    revisionId: string;
    ownerId: string;
    readableId: string;
    expectedRevisionNumber: number;
    title: string;
    excerpt: string;
    searchableText: string;
    temporalCoverage: ParsedTemporalCoverage | null;
    storageKey: string;
    contentHash: string;
    sizeBytes: number;
    links: KnowledgePageLinkSet;
    actor: KnowledgePageRevisionActor;
    message: string;
    updatedAt: string;
  }): Promise<
    | { state: 'updated'; page: StoredKnowledgePage }
    | MembershipError
    | { state: 'unchanged'; page: StoredKnowledgePage }
    | { state: 'not_found' }
    | { state: 'revision_conflict'; currentRevisionNumber: number }
    | { state: 'link_target_not_found'; target: string }
  >;
  list(input: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    interval?: KnowledgePageIntervalFilter;
    temporalBounds?: TemporalBounds;
    entityReadableId?: string;
    order?: 'timeline';
  }): Promise<Page<KnowledgePageSummary>>;
  preview(input: { ownerId: string; readableId: string; includeArchived?: boolean }): Promise<{
    page: StoredKnowledgePage;
    collectionDefinitions: Collection[];
    mentions: Entity[];
    recordReferences: KnowledgePageRecordReference[];
  } | null>;
  find(input: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<StoredKnowledgePage | null>;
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
  }): Promise<ArchiveResult<KnowledgePageReference>>;
  detail(input: { ownerId: string; readableId: string; includeArchived?: boolean }): Promise<{
    page: StoredKnowledgePage;
    collectionDefinitions: Collection[];
    mentions: Entity[];
    references: KnowledgePageReference[];
    recordReferences: KnowledgePageRecordReference[];
    backlinks: KnowledgePageReference[];
    assetUsages: KnowledgePageAssetUsage[];
    revisions: KnowledgePageRevisionSummary[];
  } | null>;
}

type StoredPageRow = Queries['FindKnowledgePage'];

type SummaryRow = Queries['ListKnowledgePages'];

type RevisionSummaryRow = Queries['ListKnowledgePageRevisions'];
function temporalRevisionColumns(coverage: ParsedTemporalCoverage | null): {
  expression: string | null;
  startMs: number | null;
  endExclusiveMs: number | null;
} {
  return {
    expression: coverage?.expression ?? null,
    startMs: coverage?.bounds.start ?? null,
    endExclusiveMs: coverage?.bounds.end ?? null,
  };
}

async function revisionAuthorColumns({
  db,
  ownerId,
  actor,
}: {
  db: TypedSQL<Queries>;
  ownerId: string;
  actor: KnowledgePageRevisionActor;
}): Promise<{
  kind: KnowledgePageRevisionActor['kind'];
  clientAuthorizationId: string | null;
  name: string;
}> {
  if (actor.kind === 'mcp_client') {
    return {
      kind: actor.kind,
      clientAuthorizationId: actor.clientAuthorizationId,
      name: actor.name,
    };
  }

  const authors = await db.FindKnowledgePageOwnerRevisionAuthor`
    /* @notNull name */
    /* @type name string */
    select coalesce(entity."name", auth_user."name") as "name"
    from "auth_user" auth_user
    left join "knowledge_profile" profile on profile."owner_id" = auth_user."id"
    left join "entity" entity
      on entity."id" = profile."self_entity_id" and entity."owner_id" = profile."owner_id"
    where auth_user."id" = ${ownerId}
  `;
  const author = authors[0];
  if (!author) {
    throw new Error('Knowledge page revision owner attribution could not be resolved');
  }
  return { kind: actor.kind, clientAuthorizationId: null, name: author.name };
}

function storedPageFrom(row: StoredPageRow): StoredKnowledgePage {
  return {
    ...row,
    collections: row.collections ? (JSON.parse(row.collections) as ResourceCollections) : null,
    revisionNumber: Number(row.revisionNumber),
    sizeBytes: Number(row.sizeBytes),
  };
}

function summaryFrom(row: SummaryRow): KnowledgePageSummary {
  return { ...row, revisionNumber: Number(row.revisionNumber) };
}

function revisionSummaryFrom(row: RevisionSummaryRow): KnowledgePageRevisionSummary {
  if (row.authorKind === 'owner' && row.authorName) {
    return {
      revisionNumber: Number(row.revisionNumber),
      title: row.title,
      temporalCoverage: row.temporalCoverage,
      author: { kind: 'owner', name: row.authorName },
      createdAt: row.createdAt,
    };
  }
  if (row.authorKind === 'mcp_client' && row.authorName) {
    return {
      revisionNumber: Number(row.revisionNumber),
      title: row.title,
      temporalCoverage: row.temporalCoverage,
      author: { kind: 'mcp_client', name: row.authorName },
      createdAt: row.createdAt,
    };
  }
  throw new Error('Knowledge page revision has invalid author attribution');
}

async function findCurrentKnowledgePage({
  db,
  ownerId,
  readableId,
}: {
  db: TypedSQL<Queries>;
  ownerId: string;
  readableId: string;
}): Promise<StoredKnowledgePage | null> {
  const rows = await db.FindCurrentKnowledgePage`
    /* @notNull id ownerId readableId currentRevisionId revisionNumber title excerpt storageKey contentHash sizeBytes createdAt updatedAt */
    select page."id", page."owner_id" as "ownerId", page."readable_id" as "readableId",
      page."current_revision_id" as "currentRevisionId", page."collections",
      revision."revision_number" as "revisionNumber", revision."title", revision."excerpt",
      revision."temporal_coverage" as "temporalCoverage",
      page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
      (select published_revision."revision_number" from "knowledge_page_revision" published_revision
        where published_revision."id" = page."published_revision_id"
          and published_revision."owner_id" = page."owner_id"
          and published_revision."page_id" = page."id") as "publishedRevisionNumber",
      revision."storage_key" as "storageKey", revision."content_hash" as "contentHash",
      revision."size_bytes" as "sizeBytes", page."created_at" as "createdAt",
      page."updated_at" as "updatedAt"
    from "knowledge_page" page
    join "knowledge_page_revision" revision
      on revision."id" = page."current_revision_id"
     and revision."page_id" = page."id"
     and revision."owner_id" = page."owner_id"
    where page."owner_id" = ${ownerId} and page."readable_id" = ${readableId}
      and page."archived_at" is null
  `;
  return rows[0] ? storedPageFrom(rows[0]) : null;
}

async function preparePageUpdate({
  db,
  input,
}: {
  db: TypedSQL<Queries>;
  input: Omit<MembershipUpdate, 'collections'> & { collections?: CollectionsPatch };
}) {
  const current = await findCurrentKnowledgePage({
    db,
    ownerId: input.ownerId,
    readableId: input.readableId,
  });
  if (!current) {
    return { state: 'not_found' as const };
  }
  if (
    input.expectedRevisionNumber !== undefined &&
    input.expectedRevisionNumber !== current.revisionNumber
  ) {
    return { state: 'revision_conflict' as const, currentRevisionNumber: current.revisionNumber };
  }
  const memberships = await prepareMemberships({ db, resource: current, patch: input.collections });
  if (memberships.state !== 'valid') {
    return memberships;
  }
  return { state: 'ready' as const, current, memberships };
}

async function resolveLinks({
  db,
  ownerId,
  links,
  self,
}: {
  db: TypedSQL<Queries>;
  ownerId: string;
  links: KnowledgePageLinkSet;
  self?: { id: string; readableId: string };
}): Promise<
  | {
      state: 'resolved';
      recordReadableIds: string[];
      entityIds: string[];
      pageReferences: Array<{ pageId: string; fragment: string | null }>;
      assetUsages: Array<{ assetId: string; presentation: 'embed' | 'attachment' }>;
    }
  | { state: 'link_target_not_found'; target: string }
> {
  for (const readableId of links.recordReadableIds) {
    const rows = await db.ResolveRecordLink`
      select record."readable_id" from "record" record
      where record."owner_id" = ${ownerId} and record."readable_id" = ${readableId}
        and (record."deleted_at" is null or exists (
          select 1 from "knowledge_page_record_reference" reference
          join "knowledge_page" page
            on page."current_revision_id" = reference."source_revision_id"
           and page."owner_id" = reference."owner_id"
          where reference."owner_id" = ${ownerId}
            and reference."target_record_readable_id" = record."readable_id"
            and page."id" = ${self?.id ?? null} and page."archived_at" is null
        ))
    `;
    if (!rows[0]) {
      return { state: 'link_target_not_found', target: `record/${readableId}` };
    }
  }
  const entityIds: string[] = [];
  for (const readableId of links.entityReadableIds) {
    const rows = await db.ResolveEntityLink`
      select "id" from "entity"
      where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
        and "archived_at" is null
    `;
    if (!rows[0]) {
      return { state: 'link_target_not_found', target: `entity/${readableId}` };
    }
    entityIds.push(rows[0].id);
  }

  const pageReferences: Array<{ pageId: string; fragment: string | null }> = [];
  for (const reference of links.pageReferences) {
    if (self?.readableId === reference.readableId) {
      pageReferences.push({ pageId: self.id, fragment: reference.fragment });
      continue;
    }
    const rows = await db.ResolvePageLink`
      select "id" from "knowledge_page"
      where "owner_id" = ${ownerId} and "readable_id" = ${reference.readableId}
        and "archived_at" is null
    `;
    if (!rows[0]) {
      return { state: 'link_target_not_found', target: `page/${reference.readableId}` };
    }
    pageReferences.push({ pageId: rows[0].id, fragment: reference.fragment });
  }

  const assetUsages: Array<{ assetId: string; presentation: 'embed' | 'attachment' }> = [];
  for (const usage of links.assetUsages) {
    const rows = await db.ResolveAssetLink`
      select "id" from "asset"
      where "owner_id" = ${ownerId} and "readable_id" = ${usage.readableId}
        and "archived_at" is null
    `;
    if (!rows[0]) {
      return { state: 'link_target_not_found', target: `asset/${usage.readableId}` };
    }
    assetUsages.push({ assetId: rows[0].id, presentation: usage.presentation });
  }

  return {
    state: 'resolved',
    entityIds,
    pageReferences,
    assetUsages,
    recordReadableIds: links.recordReadableIds,
  };
}

async function insertLinks({
  db,
  ownerId,
  revisionId,
  entityIds,
  recordReadableIds,
  pageReferences,
  assetUsages,
}: {
  db: TypedSQL<Queries>;
  ownerId: string;
  revisionId: string;
  entityIds: string[];
  recordReadableIds: string[];
  pageReferences: Array<{ pageId: string; fragment: string | null }>;
  assetUsages: Array<{ assetId: string; presentation: 'embed' | 'attachment' }>;
}): Promise<void> {
  for (const readableId of recordReadableIds) {
    await db`
      insert into "knowledge_page_record_reference"
        ("owner_id", "source_revision_id", "target_record_readable_id")
      values (${ownerId}, ${revisionId}, ${readableId})
    `;
  }
  for (const entityId of entityIds) {
    await db`
      insert into "knowledge_page_entity_mention"
        ("owner_id", "source_revision_id", "target_entity_id")
      values (${ownerId}, ${revisionId}, ${entityId})
    `;
  }
  for (const reference of pageReferences) {
    await db`
      insert into "knowledge_page_reference"
        ("owner_id", "source_revision_id", "target_page_id", "target_fragment")
      values (${ownerId}, ${revisionId}, ${reference.pageId}, ${reference.fragment ?? ''})
    `;
  }
  for (const usage of assetUsages) {
    await db`
      insert into "knowledge_page_asset_usage"
        ("owner_id", "source_revision_id", "target_asset_id", "presentation")
      values (${ownerId}, ${revisionId}, ${usage.assetId}, ${usage.presentation})
    `;
  }
}

export class KnowledgePagesRepository implements KnowledgePagesRepositoryContract {
  private readonly sql: TypedSQL<Queries>;

  constructor(sql: SQL) {
    this.sql = withTypes<Queries>(sql);
  }

  create(input: {
    pageId: string;
    revisionId: string;
    ownerId: string;
    readableId: string;
    title: string;
    excerpt: string;
    searchableText: string;
    temporalCoverage: ParsedTemporalCoverage | null;
    storageKey: string;
    contentHash: string;
    sizeBytes: number;
    links: KnowledgePageLinkSet;
    actor: KnowledgePageRevisionActor;
    message: string;
    createdAt: string;
  }): Promise<
    | { state: 'created'; page: StoredKnowledgePage }
    | { state: 'readable_id_conflict' }
    | { state: 'link_target_not_found'; target: string }
  > {
    const temporal = temporalRevisionColumns(input.temporalCoverage);
    return this.sql.begin(async (db) => {
      const resolved = await resolveLinks({
        db,
        ownerId: input.ownerId,
        links: input.links,
        self: { id: input.pageId, readableId: input.readableId },
      });
      if (resolved.state !== 'resolved') {
        return resolved;
      }

      const createdPages = await db.CreateKnowledgePage`
        /* @notNull id */
        insert into "knowledge_page"
          ("id", "owner_id", "readable_id", "current_revision_id", "created_at", "updated_at")
        values
          (${input.pageId}, ${input.ownerId}, ${input.readableId}, ${input.revisionId},
           ${input.createdAt}, ${input.createdAt})
        on conflict ("owner_id", "readable_id") do nothing
        returning "id"
      `;
      if (!createdPages[0]) {
        return { state: 'readable_id_conflict' } as const;
      }
      const author = await revisionAuthorColumns({
        db,
        ownerId: input.ownerId,
        actor: input.actor,
      });
      await db`
        insert into "knowledge_page_revision"
          ("id", "page_id", "owner_id", "revision_number", "title", "excerpt",
           "temporal_coverage", "temporal_start_ms", "temporal_end_exclusive_ms", "storage_key", "size_bytes",
           "content_hash", "author_kind",
           "author_mcp_client_authorization_id", "author_name", "created_at")
        values
          (${input.revisionId}, ${input.pageId}, ${input.ownerId}, 1, ${input.title},
           ${input.excerpt}, ${temporal.expression}, ${temporal.startMs}, ${temporal.endExclusiveMs},
           ${input.storageKey}, ${input.sizeBytes}, ${input.contentHash},
           ${author.kind}, ${author.clientAuthorizationId}, ${author.name}, ${input.createdAt})
      `;
      await insertLinks({
        db,
        ownerId: input.ownerId,
        revisionId: input.revisionId,
        entityIds: resolved.entityIds,
        recordReadableIds: resolved.recordReadableIds,
        pageReferences: resolved.pageReferences,
        assetUsages: resolved.assetUsages,
      });
      await replaceSearchDocument({
        db,
        ownerId: input.ownerId,
        resourceType: 'knowledge_page',
        readableId: input.readableId,
        label: input.title,
        summary: input.excerpt,
        body: input.searchableText,
      });

      await recordChange({
        db,
        ownerId: input.ownerId,
        change: {
          clientName: input.actor.kind === 'owner' ? null : input.actor.name,
          message: input.message,
        },
        resourceType: 'page',
        readableId: input.readableId,
        name: input.title,
        action: 'created',
        details: input.excerpt ? [input.excerpt] : [],
        pageRevisionNumber: 1,
        createdAt: input.createdAt,
      });
      return {
        state: 'created' as const,
        page: {
          id: input.pageId,
          ownerId: input.ownerId,
          readableId: input.readableId,
          currentRevisionId: input.revisionId,
          revisionNumber: 1,
          collections: null,
          archivedAt: null,
          publicId: null,
          publishedAt: null,
          publishedRevisionNumber: null,
          title: input.title,
          excerpt: input.excerpt,
          temporalCoverage: temporal.expression,
          storageKey: input.storageKey,
          contentHash: input.contentHash,
          sizeBytes: input.sizeBytes,
          createdAt: input.createdAt,
          updatedAt: input.createdAt,
        },
      };
    });
  }

  updateCollections(
    input: MembershipUpdate,
  ): ReturnType<KnowledgePagesRepositoryContract['updateCollections']> {
    return this.sql.begin('immediate', async (db) => {
      const prepared = await preparePageUpdate({ db, input });
      if (prepared.state !== 'ready') {
        return prepared;
      }
      const { current, memberships } = prepared;
      await saveMemberships({ db, input, page: current, memberships });
      return { state: 'saved' };
    });
  }

  update(
    input: Parameters<KnowledgePagesRepositoryContract['update']>[0],
  ): ReturnType<KnowledgePagesRepositoryContract['update']> {
    const temporal = temporalRevisionColumns(input.temporalCoverage);
    return this.sql.begin('immediate', async (db) => {
      const prepared = await preparePageUpdate({ db, input });
      if (prepared.state !== 'ready') {
        return prepared;
      }
      const { current, memberships } = prepared;
      if (
        current.contentHash === input.contentHash &&
        current.temporalCoverage === temporal.expression
      ) {
        await prunePageRevisions({
          db,
          ownerId: input.ownerId,
          pageId: current.id,
          now: input.updatedAt,
        });
        const page = await saveMemberships({ db, input, page: current, memberships });
        return { state: 'unchanged' as const, page };
      }
      const resolved = await resolveLinks({
        db,
        ownerId: input.ownerId,
        links: input.links,
        self: { id: current.id, readableId: current.readableId },
      });
      if (resolved.state !== 'resolved') {
        return resolved;
      }
      const revisionNumber = current.revisionNumber + 1;
      const author = await revisionAuthorColumns({
        db,
        ownerId: input.ownerId,
        actor: input.actor,
      });
      await db`
        insert into "knowledge_page_revision"
          ("id", "page_id", "owner_id", "revision_number", "title", "excerpt",
           "temporal_coverage", "temporal_start_ms", "temporal_end_exclusive_ms", "storage_key", "size_bytes",
           "content_hash", "author_kind",
           "author_mcp_client_authorization_id", "author_name", "created_at")
        values
          (${input.revisionId}, ${current.id}, ${input.ownerId}, ${revisionNumber}, ${input.title},
           ${input.excerpt}, ${temporal.expression}, ${temporal.startMs}, ${temporal.endExclusiveMs},
           ${input.storageKey}, ${input.sizeBytes}, ${input.contentHash},
           ${author.kind}, ${author.clientAuthorizationId}, ${author.name}, ${input.updatedAt})
      `;
      await insertLinks({
        db,
        ownerId: input.ownerId,
        revisionId: input.revisionId,
        entityIds: resolved.entityIds,
        recordReadableIds: resolved.recordReadableIds,
        pageReferences: resolved.pageReferences,
        assetUsages: resolved.assetUsages,
      });
      await db`
        update "knowledge_page"
        set "current_revision_id" = ${input.revisionId}, "collections" = ${memberships.collections && JSON.stringify(memberships.collections)}, "updated_at" = ${input.updatedAt}
        where "id" = ${current.id} and "owner_id" = ${input.ownerId}
      `;
      await replaceSearchDocument({
        db,
        ownerId: input.ownerId,
        resourceType: 'knowledge_page',
        readableId: input.readableId,
        label: input.title,
        summary: input.excerpt,
        body: input.searchableText,
      });
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: {
          clientName: input.actor.kind === 'owner' ? null : input.actor.name,
          message: input.message,
        },
        resourceType: 'page',
        readableId: input.readableId,
        name: input.title,
        action: 'updated',
        details: [
          ...changedText({ label: 'Title', before: current.title, after: input.title }),
          ...changedText({
            label: 'Time coverage',
            before: current.temporalCoverage,
            after: temporal.expression,
          }),
          ...(memberships.changed ? ['Collections updated'] : []),
          ...(current.contentHash !== input.contentHash ? ['Content updated'] : []),
        ],
        pageRevisionNumber: revisionNumber,
        createdAt: input.updatedAt,
      });
      await prunePageRevisions({
        db,
        ownerId: input.ownerId,
        pageId: current.id,
        now: input.updatedAt,
      });
      return {
        state: 'updated' as const,
        page: {
          ...current,
          collections: memberships.collections,
          currentRevisionId: input.revisionId,
          revisionNumber,
          title: input.title,
          excerpt: input.excerpt,
          temporalCoverage: temporal.expression,
          storageKey: input.storageKey,
          contentHash: input.contentHash,
          sizeBytes: input.sizeBytes,
          updatedAt: input.updatedAt,
        },
      };
    });
  }

  async pendingRevisionDeletions(input: {
    ownerId: string;
    pageId: string;
    afterStorageKey: string;
    limit: number;
  }): Promise<string[]> {
    const rows = await this.sql.ListPendingPageRevisionDeletions`
      /* @notNull storageKey */
      select "storage_key" as "storageKey" from "knowledge_page_revision_deletion_queue"
      where "owner_id" = ${input.ownerId} and "page_id" = ${input.pageId}
        and "storage_key" > ${input.afterStorageKey}
      order by "storage_key" limit ${input.limit}
    `;
    return rows.map((row) => row.storageKey);
  }

  async completeRevisionDeletion(input: {
    ownerId: string;
    pageId: string;
    storageKey: string;
  }): Promise<void> {
    await this.sql`
      delete from "knowledge_page_revision_deletion_queue"
      where "owner_id" = ${input.ownerId} and "page_id" = ${input.pageId} and "storage_key" = ${input.storageKey}
    `;
  }

  async list({
    ownerId,
    limit,
    offset,
    status = 'active',
    visibility = 'all',
    interval,
    temporalBounds,
    entityReadableId,
    order,
  }: {
    ownerId: string;
    limit: number;
    offset: number;
    status?: ResourceStatus;
    visibility?: PublicationVisibility;
    interval?: KnowledgePageIntervalFilter;
    temporalBounds?: TemporalBounds;
    entityReadableId?: string;
    order?: 'timeline';
  }) {
    const filterStart = temporalBounds?.start ?? null;
    const filterEnd = temporalBounds?.end ?? null;
    const ordering =
      order === 'timeline'
        ? this.sql`
        case
          when revision."temporal_coverage" is null then 0
          when revision."temporal_end_exclusive_ms" is null then 1
          else 2
        end,
        case when revision."temporal_coverage" is not null
          and revision."temporal_end_exclusive_ms" is null
          then revision."temporal_start_ms" end desc,
        case when revision."temporal_coverage" is not null
          and revision."temporal_end_exclusive_ms" is not null
          then revision."temporal_end_exclusive_ms" end desc,
        case when revision."temporal_coverage" is not null
          then revision."temporal_start_ms" end desc,
        revision."title" collate nocase,
        page."readable_id"
      `
        : this.sql`page."updated_at" desc, page."readable_id"`;
    const rowsPromise = this.sql.ListKnowledgePages`
      /* @notNull id readableId revisionNumber title excerpt createdAt updatedAt */
      select page."id", page."readable_id" as "readableId",
        revision."revision_number" as "revisionNumber", revision."title", revision."excerpt",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        page."created_at" as "createdAt", page."updated_at" as "updatedAt"
      from "knowledge_page" page
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where page."owner_id" = ${ownerId}
        and (${status} = 'archived') = (page."archived_at" is not null)
        and (
          ${entityReadableId} is null or exists (
            select 1 from "knowledge_page_entity_mention" mention
            join "entity" entity
              on entity."id" = mention."target_entity_id"
             and entity."owner_id" = mention."owner_id"
            where mention."owner_id" = page."owner_id"
              and mention."source_revision_id" = page."current_revision_id"
              and entity."readable_id" = ${entityReadableId}
              and entity."archived_at" is null
          )
        )
        and (${visibility} = 'all' or (${visibility} = 'public') = (page."published_at" is not null))
        and (
          ${interval} is null
          or (${interval} = 'without' and revision."temporal_coverage" is null)
          or (${interval} = 'with' and revision."temporal_coverage" is not null)
        )
        and (
          ${filterStart} is null
          or (
            revision."temporal_coverage" is not null
            and
            (${filterEnd} is null or revision."temporal_start_ms" < ${filterEnd})
            and (
              revision."temporal_end_exclusive_ms" is null
              or revision."temporal_end_exclusive_ms" > ${filterStart}
            )
          )
        )
      order by ${ordering}
      limit ${limit} offset ${offset}
    `;
    const countsPromise = this.sql.CountKnowledgePages`
      /* @notNull total */
      select count(*) as "total"
      from "knowledge_page" page
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where page."owner_id" = ${ownerId}
        and (${status} = 'archived') = (page."archived_at" is not null)
        and (
          ${entityReadableId} is null or exists (
            select 1 from "knowledge_page_entity_mention" mention
            join "entity" entity
              on entity."id" = mention."target_entity_id"
             and entity."owner_id" = mention."owner_id"
            where mention."owner_id" = page."owner_id"
              and mention."source_revision_id" = page."current_revision_id"
              and entity."readable_id" = ${entityReadableId}
              and entity."archived_at" is null
          )
        )
        and (${visibility} = 'all' or (${visibility} = 'public') = (page."published_at" is not null))
        and (
          ${interval} is null
          or (${interval} = 'without' and revision."temporal_coverage" is null)
          or (${interval} = 'with' and revision."temporal_coverage" is not null)
        )
        and (
          ${filterStart} is null
          or (
            revision."temporal_coverage" is not null
            and
            (${filterEnd} is null or revision."temporal_start_ms" < ${filterEnd})
            and (
              revision."temporal_end_exclusive_ms" is null
              or revision."temporal_end_exclusive_ms" > ${filterStart}
            )
          )
        )
    `;
    const [rows, counts] = await Promise.all([rowsPromise, countsPromise]);
    return pageFrom({
      items: rows.map(summaryFrom),
      total: Number(counts[0]?.total ?? 0),
      offset,
    });
  }

  async revisionsByNumber({
    ownerId,
    readableId,
    revisionNumbers,
  }: {
    ownerId: string;
    readableId: string;
    revisionNumbers: number[];
  }): Promise<StoredKnowledgePageRevision[]> {
    const rows = await this.sql.FindKnowledgePageRevisionsByNumber`
      /* @notNull revisionNumber storageKey contentHash sizeBytes */
      select revision."revision_number" as "revisionNumber",
        revision."temporal_coverage" as "temporalCoverage",
        revision."storage_key" as "storageKey", revision."content_hash" as "contentHash",
        revision."size_bytes" as "sizeBytes"
      from "knowledge_page" page
      join "knowledge_page_revision" revision
        on revision."page_id" = page."id" and revision."owner_id" = page."owner_id"
      where page."owner_id" = ${ownerId} and page."readable_id" = ${readableId}
        and page."archived_at" is null
        and revision."revision_number" in (select value from json_each(${JSON.stringify(revisionNumbers)}))
    `;
    return rows.map((row) => ({
      ...row,
      revisionNumber: Number(row.revisionNumber),
      sizeBytes: Number(row.sizeBytes),
    }));
  }

  async find({
    ownerId,
    readableId,
    includeArchived = false,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<StoredKnowledgePage | null> {
    const rows = await this.sql.FindKnowledgePage`
      /* @notNull id ownerId readableId currentRevisionId revisionNumber title excerpt storageKey contentHash sizeBytes createdAt updatedAt */
      select page."id", page."owner_id" as "ownerId", page."readable_id" as "readableId",
        page."current_revision_id" as "currentRevisionId", page."collections",
        revision."revision_number" as "revisionNumber", revision."title", revision."excerpt",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        revision."storage_key" as "storageKey", revision."content_hash" as "contentHash",
        revision."size_bytes" as "sizeBytes", page."created_at" as "createdAt",
        page."updated_at" as "updatedAt"
      from "knowledge_page" page
      join "knowledge_page_revision" revision
        on revision."id" = page."current_revision_id"
       and revision."page_id" = page."id"
       and revision."owner_id" = page."owner_id"
      where page."owner_id" = ${ownerId} and page."readable_id" = ${readableId}
        and (${includeArchived} or page."archived_at" is null)
    `;
    return rows[0] ? storedPageFrom(rows[0]) : null;
  }

  async preview({
    ownerId,
    readableId,
    includeArchived,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<{
    page: StoredKnowledgePage;
    collectionDefinitions: Collection[];
    mentions: Entity[];
    recordReferences: KnowledgePageRecordReference[];
  } | null> {
    const page = await this.find({ ownerId, readableId, includeArchived });
    if (!page) {
      return null;
    }
    const [definitions, mentions, recordReferences] = await Promise.all([
      collectionDefinitions({ db: this.sql, ownerId, keys: Object.keys(page.collections ?? {}) }),
      this.listMentions({ ownerId, revisionId: page.currentRevisionId }),
      this.recordReferenceRows({ ownerId, sourceRevisionId: page.currentRevisionId }),
    ]);
    return { page, collectionDefinitions: definitions, mentions, recordReferences };
  }

  unarchive(input: {
    ownerId: string;
    readableId: string;
    change: ChangeContext;
    unarchivedAt: string;
  }): Promise<UnarchiveResult> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindKnowledgePageUnarchiveTarget`
        /* @notNull id name revisionId */
        select resource."id", resource."archived_at" as "archivedAt", revision."title" as "name", resource."current_revision_id" as "revisionId"
        from "knowledge_page" resource
        join "knowledge_page_revision" revision on revision."id" = resource."current_revision_id" and revision."owner_id" = resource."owner_id"
        where resource."owner_id" = ${input.ownerId} and resource."readable_id" = ${input.readableId}
      `;
      const target = targets[0];
      if (!target) {
        return { state: 'not_found' };
      }
      if (!target.archivedAt) {
        return { state: 'unarchived' };
      }
      const blockers = await db.FindKnowledgePageUnarchiveBlockers`
        /* @notNull resourceType readableId name */
        /* @type resourceType 'entity' | 'page' | 'asset' */
        select 'entity' as "resourceType", entity."readable_id" as "readableId", entity."name"
        from "knowledge_page_entity_mention" mention
        join "entity" entity on entity."id" = mention."target_entity_id" and entity."owner_id" = mention."owner_id"
        where mention."owner_id" = ${input.ownerId} and mention."source_revision_id" = ${target.revisionId} and entity."archived_at" is not null
        union
        select 'page', page."readable_id", revision."title"
        from "knowledge_page_reference" reference
        join "knowledge_page" page on page."id" = reference."target_page_id" and page."owner_id" = reference."owner_id"
        join "knowledge_page_revision" revision on revision."id" = page."current_revision_id" and revision."owner_id" = page."owner_id"
        where reference."owner_id" = ${input.ownerId} and reference."source_revision_id" = ${target.revisionId}
          and page."id" != ${target.id} and page."archived_at" is not null
        union
        select 'asset', asset."readable_id", asset."name"
        from "knowledge_page_asset_usage" usage
        join "asset" asset on asset."id" = usage."target_asset_id" and asset."owner_id" = usage."owner_id"
        where usage."owner_id" = ${input.ownerId} and usage."source_revision_id" = ${target.revisionId} and asset."archived_at" is not null
      `;
      if (blockers.length) {
        return { state: 'dependencies_archived', blockers };
      }
      await db`update "knowledge_page" set "archived_at" = null where "owner_id" = ${input.ownerId} and "id" = ${target.id}`;
      await recordChange({
        db,
        ownerId: input.ownerId,
        change: input.change,
        resourceType: 'page',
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
  }): Promise<ArchiveResult<KnowledgePageReference>> {
    return this.sql.begin('immediate', async (db) => {
      const targets = await db.FindKnowledgePageArchiveTarget`
        /* @notNull id currentRevisionId */
        select "id", "current_revision_id" as "currentRevisionId",
          "archived_at" as "archivedAt", page."published_at" as "publishedAt"
        from "knowledge_page" page
        where "owner_id" = ${ownerId} and "readable_id" = ${readableId}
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
      const blockers = await this.listActiveReferringPages({
        db,
        ownerId,
        pageId: target.id,
      });
      if (blockers.length > 0) {
        return { state: 'resource_in_use' as const, blockers };
      }
      const previous = await findCurrentKnowledgePage({ db, ownerId, readableId });
      await db`
        update "knowledge_page"
        set "archived_at" = ${archivedAt}
        where "owner_id" = ${ownerId} and "id" = ${target.id}
      `;
      if (previous) {
        await recordChange({
          db,
          ownerId,
          change,
          resourceType: 'page',
          readableId,
          name: previous.title,
          action: 'archived',
          details: [],
          createdAt: archivedAt,
        });
      }
      return { state: 'archived' } as const;
    });
  }

  private async listMentions({
    ownerId,
    revisionId,
  }: {
    ownerId: string;
    revisionId: string;
  }): Promise<Entity[]> {
    const rows = await this.sql.ListKnowledgePageMentions`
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
        image."created_at" as "imageCreatedAt", image."updated_at" as "imageUpdatedAt"
      from "knowledge_page_entity_mention" mention
      join "entity" entity
        on entity."id" = mention."target_entity_id" and entity."owner_id" = mention."owner_id"
      left join "knowledge_profile" profile
        on profile."owner_id" = entity."owner_id" and profile."self_entity_id" = entity."id"
      left join "asset" image
        on image."owner_id" = entity."owner_id" and image."id" = entity."image_asset_id"
       and image."archived_at" is null
      where mention."owner_id" = ${ownerId} and mention."source_revision_id" = ${revisionId}
        and entity."archived_at" is null
      order by entity."name" collate nocase, entity."readable_id"
    `;
    return rows.map(entityFrom);
  }

  async detail({
    ownerId,
    readableId,
    includeArchived,
  }: {
    ownerId: string;
    readableId: string;
    includeArchived?: boolean;
  }): Promise<{
    page: StoredKnowledgePage;
    collectionDefinitions: Collection[];
    mentions: Entity[];
    references: KnowledgePageReference[];
    recordReferences: KnowledgePageRecordReference[];
    backlinks: KnowledgePageReference[];
    assetUsages: KnowledgePageAssetUsage[];
    revisions: KnowledgePageRevisionSummary[];
  } | null> {
    const page = await this.find({ ownerId, readableId, includeArchived });
    if (!page) {
      return null;
    }
    const [definitions, mentions, references, recordReferences, backlinks, assetUsages, revisions] =
      await Promise.all([
        collectionDefinitions({ db: this.sql, ownerId, keys: Object.keys(page.collections ?? {}) }),
        this.listMentions({ ownerId, revisionId: page.currentRevisionId }),
        this.referenceRows({ ownerId, sourceRevisionId: page.currentRevisionId }),
        this.recordReferenceRows({ ownerId, sourceRevisionId: page.currentRevisionId }),
        this.backlinkRows({ ownerId, targetPageId: page.id }),
        this.assetUsageRows({ ownerId, sourceRevisionId: page.currentRevisionId }),
        this.sql.ListKnowledgePageRevisions`
        /* @notNull revisionNumber title authorKind createdAt */
        select revision."revision_number" as "revisionNumber", revision."title",
          revision."temporal_coverage" as "temporalCoverage",
          revision."author_kind" as "authorKind", revision."author_name" as "authorName",
          revision."created_at" as "createdAt"
        from "knowledge_page_revision" revision
        where revision."owner_id" = ${ownerId} and revision."page_id" = ${page.id}
        order by revision."revision_number" desc
      `,
      ]);
    return {
      page,
      collectionDefinitions: definitions,
      mentions,
      references,
      recordReferences,
      backlinks,
      assetUsages,
      revisions: revisions.map(revisionSummaryFrom),
    };
  }

  private async listActiveReferringPages({
    db,
    ownerId,
    pageId,
  }: {
    db: TypedSQL<Queries>;
    ownerId: string;
    pageId: string;
  }): Promise<KnowledgePageReference[]> {
    const rows = await db.ListActiveKnowledgePageReferrers`
      /* @notNull id readableId revisionNumber title excerpt createdAt updatedAt fragment */
      select referring_page."id", referring_page."readable_id" as "readableId",
        current_referring_revision."revision_number" as "revisionNumber",
        current_referring_revision."title", current_referring_revision."excerpt",
        current_referring_revision."temporal_coverage" as "temporalCoverage",
        referring_page."public_id" as "publicId", referring_page."published_at" as "publishedAt", referring_page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = referring_page."published_revision_id"
            and published_revision."owner_id" = referring_page."owner_id"
            and published_revision."page_id" = referring_page."id") as "publishedRevisionNumber",
        referring_page."created_at" as "createdAt", referring_page."updated_at" as "updatedAt",
        inbound_reference."target_fragment" as "fragment"
      from "knowledge_page_reference" inbound_reference
      join "knowledge_page_revision" current_referring_revision
        on current_referring_revision."id" = inbound_reference."source_revision_id"
       and current_referring_revision."owner_id" = inbound_reference."owner_id"
      join "knowledge_page" referring_page
        on referring_page."id" = current_referring_revision."page_id"
       and referring_page."owner_id" = inbound_reference."owner_id"
       and referring_page."current_revision_id" = current_referring_revision."id"
       and referring_page."archived_at" is null
      where inbound_reference."owner_id" = ${ownerId}
        and inbound_reference."target_page_id" = ${pageId}
      order by current_referring_revision."title", referring_page."readable_id",
        inbound_reference."target_fragment"
    `;
    return rows.map(({ fragment, ...page }) => ({
      page: summaryFrom(page),
      fragment: fragment || null,
    }));
  }

  private async recordReferenceRows({
    ownerId,
    sourceRevisionId,
  }: {
    ownerId: string;
    sourceRevisionId: string;
  }): Promise<KnowledgePageRecordReference[]> {
    const rows = await this.sql.ListKnowledgePageRecordReferences`
      /* @notNull readableId provider kind available */
      select record."readable_id" as "readableId", record."title", record."provider", record."kind",
        record."deleted_at" is null as "available"
      from "knowledge_page_record_reference" reference
      join "record" record on record."owner_id" = reference."owner_id"
        and record."readable_id" = reference."target_record_readable_id"
      where reference."owner_id" = ${ownerId}
        and reference."source_revision_id" = ${sourceRevisionId}
      order by record."title", record."readable_id"
    `;
    return rows.map((row) => ({ ...row, available: Boolean(row.available) }));
  }

  private async referenceRows({
    ownerId,
    sourceRevisionId,
  }: {
    ownerId: string;
    sourceRevisionId: string;
  }): Promise<KnowledgePageReference[]> {
    const rows = await this.sql.ListKnowledgePageReferences`
      /* @notNull id readableId revisionNumber title excerpt createdAt updatedAt fragment */
      select page."id", page."readable_id" as "readableId",
        revision."revision_number" as "revisionNumber", revision."title", revision."excerpt",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        page."created_at" as "createdAt", page."updated_at" as "updatedAt",
        reference."target_fragment" as "fragment"
      from "knowledge_page_reference" reference
      join "knowledge_page" page
        on page."id" = reference."target_page_id" and page."owner_id" = reference."owner_id"
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where reference."owner_id" = ${ownerId}
        and reference."source_revision_id" = ${sourceRevisionId}
        and page."archived_at" is null
      order by revision."title", page."readable_id", reference."target_fragment"
    `;
    return rows.map(({ fragment, ...row }) => ({
      page: summaryFrom(row),
      fragment: fragment || null,
    }));
  }

  private async backlinkRows({
    ownerId,
    targetPageId,
  }: {
    ownerId: string;
    targetPageId: string;
  }): Promise<KnowledgePageReference[]> {
    const rows = await this.sql.ListKnowledgePageBacklinks`
      /* @notNull id readableId revisionNumber title excerpt createdAt updatedAt fragment */
      select page."id", page."readable_id" as "readableId",
        revision."revision_number" as "revisionNumber", revision."title", revision."excerpt",
        revision."temporal_coverage" as "temporalCoverage",
        page."public_id" as "publicId", page."published_at" as "publishedAt", page."archived_at" as "archivedAt",
        (select published_revision."revision_number" from "knowledge_page_revision" published_revision
          where published_revision."id" = page."published_revision_id"
            and published_revision."owner_id" = page."owner_id"
            and published_revision."page_id" = page."id") as "publishedRevisionNumber",
        page."created_at" as "createdAt", page."updated_at" as "updatedAt",
        reference."target_fragment" as "fragment"
      from "knowledge_page_reference" reference
      join "knowledge_page_revision" source_revision
        on source_revision."id" = reference."source_revision_id"
      join "knowledge_page" page
        on page."id" = source_revision."page_id"
       and page."current_revision_id" = source_revision."id"
       and page."owner_id" = reference."owner_id"
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where reference."owner_id" = ${ownerId} and reference."target_page_id" = ${targetPageId}
        and page."archived_at" is null
      order by revision."title", page."readable_id", reference."target_fragment"
    `;
    return rows.map(({ fragment, ...row }) => ({
      page: summaryFrom(row),
      fragment: fragment || null,
    }));
  }

  private async assetUsageRows({
    ownerId,
    sourceRevisionId,
  }: {
    ownerId: string;
    sourceRevisionId: string;
  }): Promise<KnowledgePageAssetUsage[]> {
    const rows = await this.sql.ListKnowledgePageAssetUsages`
      /* @notNull id readableId name mediaType sizeBytes createdAt updatedAt */
      /* @type presentation 'embed' | 'attachment' */
      select asset."id", asset."readable_id" as "readableId", asset."name",
        asset."public_id" as "publicId", asset."published_at" as "publishedAt", asset."archived_at" as "archivedAt",
        asset."media_type" as "mediaType", asset."extension",
        asset."size_bytes" as "sizeBytes", asset."created_at" as "createdAt",
        asset."updated_at" as "updatedAt", usage."presentation"
      from "knowledge_page_asset_usage" usage
      join "asset" asset
        on asset."id" = usage."target_asset_id" and asset."owner_id" = usage."owner_id"
      where usage."owner_id" = ${ownerId}
        and usage."source_revision_id" = ${sourceRevisionId}
        and asset."archived_at" is null
      order by asset."name" collate nocase, asset."readable_id", usage."presentation"
    `;
    return rows.map(({ presentation, ...asset }) => ({
      asset: { ...asset, sizeBytes: Number(asset.sizeBytes) },
      presentation,
    }));
  }
}
