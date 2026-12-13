import type { TypedSQL } from '@ilbertt/bun-sqlgen';
import { pageFrom } from '#backend/lib/pagination.ts';
import { type CollectionQuery, MEMBER_TYPES } from '#backend/models/collections/query.ts';
import type { Queries } from '#backend/queries.gen.ts';

export type QueryInput = CollectionQuery & {
  ownerId: string;
  readableId: string;
  limit: number;
  offset: number;
};

export async function queryMembers({ db, input }: { db: TypedSQL<Queries>; input: QueryInput }) {
  const { ownerId, readableId, search = '', sort, limit, offset } = input;
  const filters = JSON.stringify(input.filters ?? []);
  const path = sort?.property ? `$.${sort.property}` : null;
  const descending = sort?.direction === 'desc';
  const rows = await db.QueryCollectionMembers`
    /* @notNull total */
    /* @type resourceType 'entity' | 'page' | 'asset' | 'record' */
    /* @type properties string | null */
    with members as (
      select readable_id as readableId, resource_type as resourceType, title,
        json_extract(collections, ${`$.${readableId}`}) as properties
      from collection_resource
      where owner_id = ${ownerId} and unavailable_at is null and collections is not null
        and resource_type in (select value from json_each(${JSON.stringify(input.resourceTypes ?? MEMBER_TYPES)}))
        and instr(lower(title), lower(${search})) > 0
    ), filters as (
      select '$.' || (value ->> 'property') as path, value ->> 'operator' as op, value ->> 'value' as arg
      from json_each(${filters})
    ), matches as (
      select *, case when ${path} is null then title else json_extract(properties, ${path}) end as sort_value
      from members
      where properties is not null and not exists (
        select 1 from filters where (case op
          when 'isEmpty' then json_extract(properties, path) is null
          when 'isNotEmpty' then json_extract(properties, path) is not null
          when 'equals' then json_extract(properties, path) = arg
          when 'contains' then instr(lower(json_extract(properties, path)), lower(arg)) > 0
          when 'in' then json_extract(properties, path) in (select value from json_each(arg))
          when 'before' then json_extract(properties, path) < arg
          when 'after' then json_extract(properties, path) > arg
          when 'onOrBefore' then json_extract(properties, path) <= arg
          when 'onOrAfter' then json_extract(properties, path) >= arg
        end) is not true
      )
    ), result as (
      select * from matches
      order by sort_value is null, case when ${descending} then sort_value end collate nocase desc,
        sort_value collate nocase, title collate nocase, resourceType, readableId
      limit ${limit} offset ${offset}
    )
    select result.resourceType, result.readableId, result.title, result.properties,
      image.readable_id as imageReadableId, total
    from (select count(*) as total from matches)
    left join result on true
    left join entity e on result.resourceType = 'entity'
      and e.owner_id = ${ownerId} and e.readable_id = result.readableId
    left join asset image on image.owner_id = e.owner_id
      and image.id = e.image_asset_id and image.archived_at is null
    order by sort_value is null, case when ${descending} then sort_value end collate nocase desc,
      sort_value collate nocase, title collate nocase, resourceType, readableId
  `;
  return pageFrom({
    items: rows.flatMap((row) =>
      row.readableId
        ? [
            {
              resourceType: row.resourceType,
              readableId: row.readableId,
              title: row.title!,
              image: row.imageReadableId ? { readableId: row.imageReadableId } : undefined,
              properties: JSON.parse(row.properties!) as Record<string, string>,
            },
          ]
        : [],
    ),
    total: Number(rows[0]!.total),
    offset,
  });
}
