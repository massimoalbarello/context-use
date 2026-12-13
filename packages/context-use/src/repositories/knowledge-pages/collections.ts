import type { TypedSQL } from '@ilbertt/bun-sqlgen';
import {
  type CollectionsPatch,
  type PageCollections,
  patchMemberships,
} from '#backend/models/collections/membership.ts';
import type { Collection, Property } from '#backend/models/collections/model.ts';
import type {
  KnowledgePageRevisionActor,
  StoredKnowledgePage,
} from '#backend/models/knowledge-pages/model.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { recordChange } from '../record-change.ts';

type Database = TypedSQL<Queries>;
export type MembershipUpdate = {
  ownerId: string;
  readableId: string;
  actor: KnowledgePageRevisionActor;
  message: string;
  updatedAt: string;
  collections: CollectionsPatch;
  expectedRevisionNumber?: number;
};

export async function collectionDefinitions({
  db,
  ownerId,
  keys,
}: {
  db: Database;
  ownerId: string;
  keys: string[];
}): Promise<Collection[]> {
  if (!keys.length) {
    return [];
  }
  const rows = await db.PageCollectionDefinitions`
    /* @notNull readableId */
    select readable_id as readableId, title, properties
    from collections where owner_id = ${ownerId} and readable_id in (select value from json_each(${JSON.stringify(keys)}))
    order by title collate nocase, readable_id
 `;
  return rows.map((row) => ({ ...row, properties: JSON.parse(row.properties) as Property[] }));
}

export async function prepareMemberships({
  db,
  page,
  patch,
}: {
  db: Database;
  page: StoredKnowledgePage;
  patch?: CollectionsPatch;
}) {
  if (!patch) {
    return { state: 'valid' as const, collections: page.collections, changed: false };
  }
  const definitions = await collectionDefinitions({
    db,
    ownerId: page.ownerId,
    keys: Object.keys(patch),
  });
  const result = patchMemberships({ current: page.collections, patch, definitions });
  if (result.state !== 'valid') {
    return result;
  }
  return {
    ...result,
    changed: JSON.stringify(result.collections) !== JSON.stringify(page.collections),
  };
}

export async function saveMemberships({
  db,
  page,
  memberships,
  input,
}: {
  db: Database;
  page: StoredKnowledgePage;
  memberships: { changed: boolean; collections: PageCollections };
  input: Omit<MembershipUpdate, 'collections'>;
}) {
  if (!memberships.changed) {
    return page;
  }
  const { collections } = memberships;
  const { ownerId, readableId, actor, message, updatedAt } = input;
  await db`update knowledge_page set collections = ${collections && JSON.stringify(collections)}, updated_at = ${updatedAt}
     where owner_id = ${ownerId} and id = ${page.id}`;
  await recordChange({
    db,
    ownerId,
    readableId,
    change: { clientName: actor.kind === 'owner' ? null : actor.name, message },
    resourceType: 'page',
    name: page.title,
    action: 'updated',
    details: ['Collections updated'],
    createdAt: updatedAt,
  });
  return { ...page, collections, updatedAt };
}
