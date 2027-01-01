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

export async function assertHostedStore(db: SQL) {
  const rows = await db`select 1 from local_workspace limit 1`;
  if (rows.length) {
    throw new OwnerRegistrationError('owner_registration_state_invalid');
  }
}
