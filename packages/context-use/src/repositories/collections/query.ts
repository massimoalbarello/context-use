import type { TypedSQL } from '@ilbertt/bun-sqlgen';
import { pageFrom } from '#backend/lib/pagination.ts';
import type { CollectionQuery } from '#backend/models/collections/query.ts';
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
  const path = sort ? `$.${sort.property}` : null;
  const descending = sort?.direction === 'desc';
  const rows = await db.QueryCollectionMembers`
    /* @notNull total */
    /* @type properties string | null */
    with members as (
      select p.readable_id as readableId, r.title, json_extract(p.collections, ${`$.${readableId}`}) as properties
      from knowledge_page p join knowledge_page_revision r
        on r.id = p.current_revision_id and r.page_id = p.id and r.owner_id = p.owner_id
      where p.owner_id = ${ownerId} and p.archived_at is null and p.collections is not null
        and instr(lower(r.title), lower(${search})) > 0
    ), filters as (
      select '$.' || (value ->> 'property') as path, value ->> 'operator' as op, value ->> 'value' as arg
      from json_each(${filters})
    ), matches as (
      select *, json_extract(properties, ${path}) as sort_value from members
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
        sort_value collate nocase, title collate nocase, readableId
      limit ${limit} offset ${offset}
    )
    select readableId, title, properties, total from (select count(*) as total from matches)
    left join result on true
    order by sort_value is null, case when ${descending} then sort_value end collate nocase desc,
      sort_value collate nocase, title collate nocase, readableId
  `;
  return pageFrom({
    items: rows.flatMap((row) =>
      row.readableId
        ? [
            {
              readableId: row.readableId,
              title: row.title!,
              properties: JSON.parse(row.properties!) as Record<string, string>,
            },
          ]
        : [],
    ),
    total: Number(rows[0]!.total),
    offset,
  });
}
