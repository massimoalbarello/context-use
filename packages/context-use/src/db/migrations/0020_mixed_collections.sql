alter table "asset" add column "collections" text
  check ("collections" is null or (json_valid("collections") and json_type("collections") = 'object'));
alter table "record" add column "collections" text
  check ("collections" is null or (json_valid("collections") and json_type("collections") = 'object'));

-- statement-breakpoint
create view "collection_resource" as
  select p.owner_id, 'page' as resource_type, p.readable_id, r.title,
         p.archived_at as unavailable_at, p.collections
  from knowledge_page p join knowledge_page_revision r
    on r.id = p.current_revision_id and r.page_id = p.id and r.owner_id = p.owner_id
  union all
  select owner_id, 'asset', readable_id, name, archived_at, collections from asset
  union all
  select owner_id, 'record', readable_id, title, deleted_at, collections from record;
