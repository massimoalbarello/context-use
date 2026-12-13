import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import { pageFrom } from '#backend/lib/pagination.ts';
import type {
  CollectionsPatch,
  ResourceCollections,
} from '#backend/models/collections/membership.ts';
import {
  type Collection,
  type Property,
  updatedProperties,
} from '#backend/models/collections/model.ts';
import { type MemberType, prepareCollectionQuery } from '#backend/models/collections/query.ts';
import type { ChangeContext } from '#backend/models/history/model.ts';
import type { Queries } from '#backend/queries.gen.ts';
import { prepareMemberships } from '../collection-memberships.ts';
import { recordChange } from '../record-change.ts';
import { type QueryInput, queryMembers } from './query.ts';
import { indexCollection } from './search.ts';

type Key = { ownerId: string; readableId: string };
type Change = Key & { change: ChangeContext; now: string };
export type UpdateCollection = {
  title?: string;
  description?: string;
  properties?: Property[];
  propertyOrder?: string[];
};

function collectionChanges({
  previous,
  title = previous.title,
  description: newDescription,
  properties,
  propertyOrder,
}: UpdateCollection & { previous: Collection }) {
  const description = newDescription ?? previous.description;
  const next = updatedProperties({ previous: previous.properties, properties, propertyOrder });
  if (!next) {
    return;
  }
  const details: string[] = [];
  if (title !== previous.title) {
    details.push('Title updated');
  }
  if (description !== previous.description) {
    details.push('Description updated');
  }
  if (JSON.stringify(next) !== JSON.stringify(previous.properties)) {
    details.push(propertyOrder ? 'Properties reordered' : 'Properties updated');
  }
  return { title, description, properties: next, details };
}

async function find({
  db,
  ownerId,
  readableId,
}: Key & { db: TypedSQL<Queries> }): Promise<Collection | null> {
  const [row] = await db.FindCollection`
    /* @notNull readableId */
    select readable_id as readableId, title, description, properties from collections
    where owner_id = ${ownerId} and readable_id = ${readableId}
  `;
  return row ? { ...row, properties: JSON.parse(row.properties) as Property[] } : null;
}

async function incompatibleValues({
  db,
  input,
  previous,
  next,
}: {
  db: TypedSQL<Queries>;
  input: Key;
  previous: Property[];
  next: Property[];
}) {
  const restrictions: Record<string, string[] | null> = {};
  for (const field of previous) {
    if (field.type === 'pageInterval') {
      continue;
    }
    const replacement = next.find((p) => p.key === field.key);
    if (field.type !== replacement?.type) {
      restrictions[field.key] = null;
    } else if (field.type === 'category' && replacement.type === 'category') {
      const removed = field.options.filter((option) => !replacement.options.includes(option));
      if (removed.length) {
        restrictions[field.key] = removed;
      }
    }
  }
  if (!Object.keys(restrictions).length) {
    return;
  }
  // Include archived resources and record tombstones so restoring them remains safe.
  const [row] = await db.CollectionPropertyInUse`
    /* @notNull property affected */
    /* @type property string */
    select v.key as property, count(*) as affected
    from collection_resource p, json_each(p.collections, ${`$.${input.readableId}`}) v
    join json_each(${JSON.stringify(restrictions)}) blocked on blocked.key = v.key
    where p.owner_id = ${input.ownerId} and (blocked.type='null' or v.value in (select value from json_each(blocked.value)))
    group by v.key order by v.key limit 1
  `;
  if (row) {
    return {
      state: 'property_in_use' as const,
      property: row.property,
      affected: Number(row.affected),
    };
  }
}

export type MemberUpdate = Key & {
  resourceType: Exclude<MemberType, 'page'>;
  collections: CollectionsPatch;
  change: ChangeContext;
};
export class CollectionsRepository {
  private readonly sql: TypedSQL<Queries>;
  constructor(sql: SQL) {
    this.sql = withTypes<Queries>(sql);
  }
  find(input: Key) {
    return find({ ...input, db: this.sql });
  }
  async list({
    ownerId,
    memberType,
    limit,
    offset,
  }: {
    ownerId: string;
    memberType?: MemberType;
    limit: number;
    offset: number;
  }) {
    const rows = await this.sql.ListCollections`
      /* @notNull total */
      with counts as (
        select c.key, count(*) as members, max(p.resource_type = ${memberType ?? null}) as has_type
        from collection_resource p, json_each(p.collections) c
        where p.owner_id = ${ownerId} and p.unavailable_at is null and p.collections is not null
        group by c.key
      ), matches as (
        select readable_id, title, coalesce(members, 0) as memberCount
        from collections left join counts on counts.key = collections.readable_id
        where owner_id = ${ownerId}
          and (${memberType ?? null} is null or has_type = 1)
      ), selected as (
        select * from matches order by title collate nocase, readable_id
        limit ${limit} offset ${offset}
      )
      select selected.readable_id as readableId, selected.title, c.description, c.properties, memberCount, total
      from (select count(*) as total from matches)
      left join selected on true
      left join collections c on c.owner_id = ${ownerId} and c.readable_id = selected.readable_id
      order by selected.title collate nocase, selected.readable_id
    `;
    return pageFrom({
      items: rows.flatMap((row) =>
        row.readableId
          ? [
              {
                readableId: row.readableId,
                title: row.title!,
                description: row.description,
                memberCount: Number(row.memberCount),
                properties: JSON.parse(row.properties!) as Property[],
              },
            ]
          : [],
      ),
      total: Number(rows[0]!.total),
      offset,
    });
  }
  query(input: QueryInput) {
    return this.sql.begin(async (db) => {
      const collection = await find({ ...input, db });
      if (!collection) {
        return { state: 'not_found' as const };
      }
      const prepared = prepareCollectionQuery({ collection, query: input });
      if (typeof prepared === 'string') {
        return { state: 'invalid_query' as const, message: prepared };
      }
      return {
        state: 'ok' as const,
        page: await queryMembers({ db, input: { ...input, ...prepared } }),
      };
    });
  }
  updateMember(input: MemberUpdate & { now: string }) {
    const { ownerId, readableId, resourceType, change, now } = input;
    return this.sql.begin('immediate', async (db) => {
      const [row] = await db.FindCollectionMember`
        /* @notNull title */
        select title,collections from collection_resource
        where owner_id = ${ownerId} and readable_id = ${readableId}
          and resource_type = ${resourceType} and unavailable_at is null
      `;
      if (!row) {
        return { state: 'not_found' as const };
      }
      const current = row.collections ? (JSON.parse(row.collections) as ResourceCollections) : null;
      const result = await prepareMemberships({
        db,
        resource: { ownerId, collections: current },
        patch: input.collections,
      });
      if (result.state !== 'valid') {
        return result;
      }
      if (result.changed) {
        const values = result.collections && JSON.stringify(result.collections);
        switch (resourceType) {
          case 'entity':
            await db`update entity set collections = ${values} where owner_id = ${ownerId} and readable_id = ${readableId}`;
            break;
          case 'asset':
            await db`update asset set collections = ${values} where owner_id = ${ownerId} and readable_id = ${readableId}`;
            break;
          case 'record':
            await db`update record set collections = ${values} where owner_id = ${ownerId} and readable_id = ${readableId}`;
            break;
        }
        await recordChange({
          db,
          ownerId,
          readableId,
          change,
          resourceType,
          name: row.title,
          action: 'updated',
          details: ['Collections updated'],
          createdAt: now,
        });
      }
      return { state: 'saved' as const, collections: result.collections };
    });
  }
  create({
    ownerId,
    id,
    title,
    description,
    properties,
    readableId,
    now,
    change,
  }: Change & Collection & { id: string; description: string }) {
    return this.sql.begin('immediate', async (db) => {
      const inserted = await db.CreateCollection`
        insert into collections(id, owner_id, readable_id, title, description, properties, created_at, updated_at)
        values (${id}, ${ownerId}, ${readableId}, ${title}, ${description}, ${JSON.stringify(properties)}, ${now}, ${now})
        on conflict(owner_id, readable_id) do nothing returning readable_id
      `;
      if (!inserted.length) {
        return { state: 'title_conflict' as const };
      }
      await indexCollection({ db, ownerId, readableId, title, description });
      await recordChange({
        db,
        ownerId,
        change,
        resourceType: 'collection',
        readableId,
        name: title,
        action: 'created',
        details: [],
        createdAt: now,
      });
      return {
        state: 'saved' as const,
        collection: { readableId, title, description, properties },
      };
    });
  }
  update(input: Change & UpdateCollection) {
    return this.sql.begin('immediate', async (db) => {
      const previous = await find({ ...input, db });
      if (!previous) {
        return { state: 'not_found' as const };
      }
      const { ownerId, readableId, change, now } = input;
      const update = collectionChanges({ ...input, previous });
      if (!update) {
        return { state: 'invalid_property_order' as const };
      }
      const { title, description, properties, details } = update;
      if (!details.length) {
        return { state: 'saved' as const, collection: previous };
      }
      if (input.properties) {
        const conflict = await incompatibleValues({
          db,
          input,
          previous: previous.properties,
          next: properties,
        });
        if (conflict) {
          return conflict;
        }
      }
      await db`update collections
        set title = ${title}, description = ${description}, properties = ${JSON.stringify(properties)}, updated_at = ${now}
        where owner_id = ${ownerId} and readable_id = ${readableId}`;
      if (title !== previous.title || description !== previous.description) {
        await indexCollection({ db, ownerId, readableId, title, description });
      }
      await recordChange({
        db,
        ownerId,
        change,
        resourceType: 'collection',
        readableId,
        name: title,
        action: 'updated',
        details,
        createdAt: now,
      });
      return {
        state: 'saved' as const,
        collection: { readableId, title, description, properties },
      };
    });
  }
}
export type CollectionsRepositoryContract = Pick<
  CollectionsRepository,
  'find' | 'list' | 'query' | 'create' | 'update' | 'updateMember'
>;
