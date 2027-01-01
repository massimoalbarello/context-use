alter table workspace_import add column setup_hash text;

-- A successful first registration permanently consumes the protected claim.
create trigger consume_initial_owner_claim after insert on auth_passkey
begin
  update workspace_import set setup_hash = null where owner_id = new.userId;
end;
