import { Elysia, StatusMap, t } from 'elysia';
import { API_PATH } from '#backend/lib/api-path.ts';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { UnauthorizedError } from '#backend/lib/errors.ts';
import { createManagedSyncsController } from '#backend/routes/api/syncs/managed/controller.ts';
import type { ManagedSyncsServiceContract } from '#backend/services/syncs/managed.ts';

const CALLBACK_PREFIX = '/open-sync';
export const OPEN_SYNC_PATH = `${API_PATH}${CALLBACK_PREFIX}`;

export type SyncFetch = (request: Request) => Promise<Response>;
export function createSyncRoutes(input: {
  auth: Auth;
  syncProviderLocation: SyncProviderLocation;
  fetch: SyncFetch;
  syncs: ManagedSyncsServiceContract;
}) {
  return new Elysia({ prefix: API_PATH })
    .get(`${CALLBACK_PREFIX}/oauth/callback`, ({ request }) => input.fetch(request))
    .get(
      `${CALLBACK_PREFIX}/providers/:providerId/return/:id`,
      async ({ request, params, redirect }) => {
        const session = await input.auth.getSession({ headers: request.headers });
        if (session?.user.id !== OWNER_USER_ID) {
          throw new UnauthorizedError();
        }
        const response = await input.fetch(request);
        let outcome: 'connected' | 'failed' = 'failed';
        if (response.ok) {
          try {
            await input.syncs.completeConnection({
              actorId: session.user.id,
              providerId: params.providerId,
              connectionId: params.id,
            });
            outcome = 'connected';
          } catch {
            // Return to the host's connection screen so the owner can retry.
          }
        } else if (
          response.status !== StatusMap['Bad Request'] ||
          (
            await response
              .clone()
              .json()
              .catch(() => null)
          )?.error !== 'provider_request_failed'
        ) {
          return response;
        }
        return redirect(input.syncProviderLocation({ providerId: params.providerId, outcome }));
      },
      {
        params: t.Object({
          providerId: t.String({ pattern: '^[a-z][a-z0-9-]{0,63}$' }),
          id: t.String({ pattern: '^connection_[a-f0-9-]{36}$' }),
        }),
      },
    )
    .use(createManagedSyncsController({ auth: input.auth, syncs: input.syncs }));
}

export type SyncProviderLocation = (input: {
  providerId: string;
  outcome: 'connected' | 'failed';
}) => string;
