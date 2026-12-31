create table "local_workspace" (
  "owner_id" text primary key not null references "auth_user" ("id"),
  "workspace_id" text not null unique
);
