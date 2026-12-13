alter table "collections" add column "description" text
  check ("description" is null or length(trim("description")) between 1 and 240);
