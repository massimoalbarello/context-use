create table workspace_import (
  owner_id text not null primary key references auth_user(id),
  workspace_id text not null,
  digest text not null,
  committed_at text not null
);
