-- Reset the activity log once. Page revisions and resource data are stored separately.
drop table "resource_change";

create table "resource_change" (
  "sequence" integer primary key autoincrement,
  "owner_id" text not null references "auth_user" ("id") on delete cascade,
  "resource_type" text not null,
  "readable_id" text not null,
  "name" text not null,
  "action" text not null,
  "message" text not null check (length(trim("message")) between 1 and 280),
  "client_name" text,
  "details" text not null check (json_valid("details") and json_type("details") = 'array'),
  "page_revision_number" integer check ("page_revision_number" > 0),
  "created_at" text not null
);

create index "resource_change_owner_order" on "resource_change" ("owner_id", "created_at" desc, "sequence" desc);
