-- Widen the type constraint while retaining the row IDs used by the contentless FTS index.
create table "hypermedia_search_document_new" (
  "id" integer primary key,
  "owner_id" text not null references "auth_user" ("id") on delete cascade,
  "resource_type" text not null,
  "readable_id" text not null,
  unique ("owner_id", "resource_type", "readable_id"),
  check ("resource_type" in ('entity', 'knowledge_page', 'asset', 'record', 'collection'))
);

-- statement-breakpoint
insert into "hypermedia_search_document_new" ("id", "owner_id", "resource_type", "readable_id")
select "id", "owner_id", "resource_type", "readable_id" from "hypermedia_search_document";

-- statement-breakpoint
drop trigger "hypermedia_search_document_delete";
drop table "hypermedia_search_document";
alter table "hypermedia_search_document_new" rename to "hypermedia_search_document";

create trigger "hypermedia_search_document_delete"
after delete on "hypermedia_search_document"
begin
  delete from "hypermedia_search_fts" where "rowid" = old."id";
end;
