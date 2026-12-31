alter table "asset" add column "source_created_at" text;

create index "asset_owner_source_date_idx"
  on "asset" ("owner_id", coalesce("source_created_at", "updated_at") desc, "id" desc);
