alter table "api_key" add column "sync_kind" text not null default 'api'
  check ("sync_kind" in ('api', 'assets-shortcut'));
