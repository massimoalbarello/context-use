import { type TypedSQL, withTypes } from '@ilbertt/bun-sqlgen';
import type { SQL } from 'bun';
import {
  OWNER_USER_ID,
  type OwnerRegistrationPersistenceState,
} from '#backend/lib/auth/owner-registration.ts';
import type { Queries } from '#backend/queries.gen.ts';

export interface OwnerRegistrationRepositoryContract {
  state(): Promise<OwnerRegistrationPersistenceState>;
}

export class OwnerRegistrationRepository implements OwnerRegistrationRepositoryContract {
  private readonly sql: TypedSQL<Queries>;

  constructor(sql: SQL) {
    this.sql = withTypes<Queries>(sql);
  }

  async state(): Promise<OwnerRegistrationPersistenceState> {
    const rows = await this.sql.ReadOwnerRegistrationState`
      /* @type ownerExists number */
      /* @type passkeyExists number */
      /* @type pendingClaim number */
      select
        exists(select 1 from "auth_user" where "id" = ${OWNER_USER_ID}) as "ownerExists",
        exists(select 1 from "auth_passkey" where "userId" = ${OWNER_USER_ID}) as "passkeyExists",
        exists(select 1 from workspace_import where owner_id=${OWNER_USER_ID} and setup_hash is not null) as "pendingClaim"
    `;
    const row = rows[0];
    return {
      ownerExists: Boolean(row?.ownerExists),
      pendingClaim: Boolean(row?.pendingClaim),
      passkeyExists: Boolean(row?.passkeyExists),
    };
  }
}
