create table device (
  id integer primary key check (id = 1),
  host_id text not null,
  keychain_id text not null
);

create table registration (
  provider text not null,
  client_id text not null,
  subject text not null,
  label text not null,
  primary key (provider, client_id, subject)
);

create table message (
  id integer primary key,
  workspace text not null,
  provider text not null,
  account text not null,
  role text not null check (role in ('user', 'assistant')),
  body text not null,
  addresses text not null,
  unique (workspace, id)
);

create table summary (
  workspace text primary key not null,
  through_id integer not null,
  body text not null,
  foreign key (workspace, through_id) references message (workspace, id)
);
