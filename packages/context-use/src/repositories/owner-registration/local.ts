import type { SQL } from 'bun';
import {
  OWNER_DISPLAY_NAME,
  OWNER_SYNTHETIC_EMAIL,
  OWNER_USER_ID,
  OwnerRegistrationError,
} from '#backend/lib/auth/owner-registration.ts';

// A missing passkey alone cannot identify a local workspace.
export function openLocalOwner(database: SQL): Promise<string> {
  return database.begin(async (db) => {
    const [state] = await db`
      select
        (select workspace_id from local_workspace where owner_id = ${OWNER_USER_ID}) as workspace,
        (select count(*) from auth_user) as owners,
        exists(select 1 from auth_passkey) as passkeys
    `;
    if (state.workspace && state.owners === 1 && !state.passkeys) {
      return state.workspace;
    }
    if (state.owners || state.passkeys || state.workspace) {
      throw new OwnerRegistrationError('owner_registration_state_invalid');
    }
    const now = new Date().toISOString();
    const workspaceId = crypto.randomUUID();
    await db`
      insert into auth_user (id, name, email, emailVerified, createdAt, updatedAt)
      values (${OWNER_USER_ID}, ${OWNER_DISPLAY_NAME}, ${OWNER_SYNTHETIC_EMAIL}, 1, ${now}, ${now})
    `;
    await db`insert into local_workspace (owner_id, workspace_id) values (${OWNER_USER_ID}, ${workspaceId})`;
    return workspaceId;
  });
}

export async function assertHostedStore({ db, setupHash }: { db: SQL; setupHash?: string }) {
  const [row] = await db`
    select exists(select 1 from local_workspace) as is_local,
    (select setup_hash from workspace_import where owner_id=${OWNER_USER_ID}) as pending,
    (select digest from workspace_import where owner_id=${OWNER_USER_ID}) as digest
  `;
  if (row.is_local || (row.pending !== null && row.pending !== setupHash)) {
    throw new OwnerRegistrationError('owner_registration_state_invalid');
  }
  return { pending: row.pending !== null, digest: row.digest as string | null };
}

export async function workspaceEmpty(db: SQL) {
  const [row] = await db`
    select
    not exists(select 1 from entity where owner_id=${OWNER_USER_ID}) and
    not exists(select 1 from knowledge_page where owner_id=${OWNER_USER_ID}) and
    not exists(select 1 from collections where owner_id=${OWNER_USER_ID}) and
    not exists(select 1 from asset where owner_id=${OWNER_USER_ID}) and
    not exists(select 1 from record where owner_id=${OWNER_USER_ID}) and
    not exists(select 1 from resource_change where owner_id=${OWNER_USER_ID}) as empty
  `;
  return Boolean(row.empty);
}
