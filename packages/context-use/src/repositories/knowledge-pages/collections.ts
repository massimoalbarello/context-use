import type { TypedSQL } from '@ilbertt/bun-sqlgen';
import type {
  CollectionsPatch,
  ResourceCollections,
} from '#backend/models/collections/membership.ts';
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

export async function saveMemberships({
  db,
  page,
  memberships,
  input,
}: {
  db: Database;
  page: StoredKnowledgePage;
  memberships: { changed: boolean; collections: ResourceCollections };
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
