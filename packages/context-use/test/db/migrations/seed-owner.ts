import type { SQL } from 'bun';

const NOW = '2026-09-11T09:00:00.000Z';
const CONTENT_HASH_LENGTH = 64;
const HASH = 'a'.repeat(CONTENT_HASH_LENGTH);

export async function seedOwner({ database, ownerId }: { database: SQL; ownerId: string }) {
  await database.begin(async (db) => {
    await db`
      insert into "auth_user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      values (${ownerId}, ${ownerId}, ${`${ownerId}@example.invalid`}, 1, ${NOW}, ${NOW})
    `;
    for (const name of ['source', 'knowledge_page']) {
      const id = `${ownerId}-${name}`;
      await db`
        insert into "knowledge_page" ("id", "owner_id", "readable_id", "current_revision_id", "created_at", "updated_at")
        values (${id}, ${ownerId}, ${id.replaceAll('_', '-')}, ${`${id}-revision`}, ${NOW}, ${NOW})
      `;
      await db`
        insert into "knowledge_page_revision"
          ("id", "page_id", "owner_id", "revision_number", "title", "excerpt", "storage_key",
           "size_bytes", "content_hash", "author_kind", "author_name", "created_at")
        values (${`${id}-revision`}, ${id}, ${ownerId}, 1, 'Page', '', ${id}, 1, ${HASH}, 'owner', 'Owner', ${NOW})
      `;
    }
    await db`
      insert into "entity" ("id", "owner_id", "readable_id", "name", "description", "created_at", "updated_at")
      values (${`${ownerId}-entity`}, ${ownerId}, 'entity', 'Entity', 'Test entity', ${NOW}, ${NOW})
    `;
    await db`
      insert into "asset" ("id", "owner_id", "readable_id", "name", "media_type", "size_bytes", "content_hash", "storage_key", "created_at", "updated_at")
      values (${`${ownerId}-asset`}, ${ownerId}, 'asset', 'Asset', 'text/plain', 1, ${HASH}, ${`${ownerId}/asset`}, ${NOW}, ${NOW})
    `;
    await db`
      insert into "record"
        ("owner_id", "readable_id", "source_id", "kind", "provider", "title", "storage_key", "content_hash", "size_bytes", "created_at", "updated_at")
      values (${ownerId}, ${`${ownerId}-record`}, 'source', 'note', 'notion', 'Record', ${`${ownerId}/record`}, ${HASH}, 1, ${NOW}, ${NOW})
    `;
  });
}
