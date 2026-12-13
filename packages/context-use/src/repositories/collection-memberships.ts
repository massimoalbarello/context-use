import type { TypedSQL } from '@ilbertt/bun-sqlgen';
import {
  type CollectionsPatch,
  patchMemberships,
  type ResourceCollections,
} from '#backend/models/collections/membership.ts';
import type { Collection, Property } from '#backend/models/collections/model.ts';
import type { Queries } from '#backend/queries.gen.ts';

type Database = TypedSQL<Queries>;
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
  const rows = await db.ResourceCollectionDefinitions`
    /* @notNull readableId */
    select readable_id as readableId, title, description, properties
    from collections where owner_id = ${ownerId} and readable_id in (select value from json_each(${JSON.stringify(keys)}))
    order by title collate nocase, readable_id
 `;
  return rows.map((row) => ({ ...row, properties: JSON.parse(row.properties) as Property[] }));
}

export async function prepareMemberships({
  db,
  resource,
  patch,
}: {
  db: Database;
  resource: { ownerId: string; collections: ResourceCollections };
  patch?: CollectionsPatch;
}) {
  if (!patch) {
    return { state: 'valid' as const, collections: resource.collections, changed: false };
  }
  const definitions = await collectionDefinitions({
    db,
    ownerId: resource.ownerId,
    keys: Object.keys(patch),
  });
  const result = patchMemberships({ current: resource.collections, patch, definitions });
  if (result.state !== 'valid') {
    return result;
  }
  return {
    ...result,
    changed: JSON.stringify(result.collections) !== JSON.stringify(resource.collections),
  };
}

export async function resourceMemberships({
  db,
  ownerId,
  raw,
}: {
  db: Database;
  ownerId: string;
  raw: string | null;
}) {
  const collections = raw ? (JSON.parse(raw) as ResourceCollections) : null;
  return {
    collections,
    collectionDefinitions: await collectionDefinitions({
      db,
      ownerId,
      keys: Object.keys(collections ?? {}),
    }),
  };
}
