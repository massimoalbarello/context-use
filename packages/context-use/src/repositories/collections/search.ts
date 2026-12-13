import type { SQL } from 'bun';
import type { Collection } from '#backend/models/collections/model.ts';
import { replaceSearchDocument } from '../search-index.ts';

type SearchFields = Pick<Collection, 'readableId' | 'title' | 'description'>;
const BATCH_SIZE = 100;

export function indexCollection({
  db,
  ownerId,
  readableId,
  title,
  description,
}: SearchFields & { db: SQL; ownerId: string }) {
  return replaceSearchDocument({
    db,
    ownerId,
    resourceType: 'collection',
    readableId,
    label: title,
    summary: description ?? '',
  });
}

function missingCollections({ db, ownerId, after }: { db: SQL; ownerId: string; after: string }) {
  return db<SearchFields[]>`
    select c.readable_id as readableId, c.title, c.description
    from collections c
    where c.owner_id = ${ownerId} and c.readable_id > ${after}
      and not exists (
        select 1 from hypermedia_search_resource r
        join hypermedia_search_fts f on f.rowid = r.id
        where r.owner_id = c.owner_id and r.resource_type = 'collection'
          and r.readable_id = c.readable_id
      )
    order by c.readable_id limit ${BATCH_SIZE}
  `;
}

/** Explicit upgrade operation. Committed documents are the checkpoint for a retry. */
export async function* indexExistingCollections({ db, ownerId }: { db: SQL; ownerId: string }) {
  const [owner] = await db`select id from auth_user where id = ${ownerId}`;
  if (!owner) {
    throw new Error('Unknown collection owner');
  }
  let after = '';
  while (true) {
    const rows = await db.begin('immediate', async (tx) => {
      const batch = await missingCollections({ db: tx, ownerId, after });
      for (const row of batch) {
        await indexCollection({ db: tx, ownerId, ...row });
      }
      return batch;
    });
    if (!rows.length) {
      break;
    }
    after = rows.at(-1)!.readableId;
    yield rows.length;
  }
  if ((await missingCollections({ db, ownerId, after: '' })).length) {
    throw new Error('Collection indexing is incomplete. Retry the operation.');
  }
}
