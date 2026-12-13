-- The application owns the resource types. Keep the row IDs used by the contentless FTS index.
create table "hypermedia_search_resource" (
  "id" integer primary key,
  "owner_id" text not null references "auth_user" ("id") on delete cascade,
  "resource_type" text not null,
  "readable_id" text not null,
  unique ("owner_id", "resource_type", "readable_id")
);

-- statement-breakpoint
insert into "hypermedia_search_resource" ("id", "owner_id", "resource_type", "readable_id")
select "id", "owner_id", "resource_type", "readable_id" from "hypermedia_search_document";

-- statement-breakpoint
drop trigger "hypermedia_search_document_delete";
drop table "hypermedia_search_document";

create trigger "hypermedia_search_resource_delete"
after delete on "hypermedia_search_resource"
begin
  delete from "hypermedia_search_fts" where "rowid" = old."id";
end;
