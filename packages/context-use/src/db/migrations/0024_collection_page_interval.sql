drop view "collection_resource";

-- statement-breakpoint
create view "collection_resource" as
  select p.owner_id, 'page' as resource_type, p.readable_id, r.title,
         p.archived_at as unavailable_at, p.collections,
         r.temporal_coverage, r.temporal_start_ms, r.temporal_end_exclusive_ms
  from knowledge_page p join knowledge_page_revision r
    on r.id = p.current_revision_id and r.page_id = p.id and r.owner_id = p.owner_id
  union all
  select owner_id, 'asset', readable_id, name, archived_at, collections, null, null, null from asset
  union all
  select owner_id, 'record', readable_id, title, deleted_at, collections, null, null, null from record
  union all
  select owner_id, 'entity', readable_id, name, archived_at, collections, null, null, null from entity;
