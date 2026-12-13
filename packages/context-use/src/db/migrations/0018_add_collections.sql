create table "collections" (
  "id" text primary key not null,
  "owner_id" text not null references "auth_user" ("id") on delete cascade,
  "readable_id" text not null,
  "title" text not null check (length(trim("title")) between 1 and 240),
  "properties" text not null default '[]' check (json_valid("properties") and json_type("properties") = 'array'),
  "created_at" text not null,
  "updated_at" text not null,
  unique ("owner_id", "readable_id"),
  check (length("readable_id") between 1 and 120),
  check ("readable_id" not glob '*[^a-z0-9-]*'),
  check ("readable_id" not like '-%' and "readable_id" not like '%-' and "readable_id" not like '%--%')
);

alter table "knowledge_page" add column "collections" text
  check ("collections" is null or (json_valid("collections") and json_type("collections") = 'object'));
