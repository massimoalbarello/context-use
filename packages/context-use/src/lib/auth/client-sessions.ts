import { electron } from '@better-auth/electron';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from 'better-auth/api';
import {
  connectSchema,
  consumePasskeyChangeApproval,
  disconnectSchema,
  requireOwnerSession,
} from './passkey-changes.ts';

export function clientSessions() {
  // Register only explicit pairing and exchange. The Electron sign-in hooks can
  // otherwise issue transfer codes independently of a reviewed client change.
  const { electronToken, electronTransferUser } = electron().endpoints;
  return {
    id: 'client-sessions',
    hooks: {
      before: [
        {
          matcher: (ctx: { path?: string }) => ctx.path === electronTransferUser.path,
          handler: createAuthMiddleware(async (ctx) => {
            const ownerSession = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
            const change = connectSchema.safeParse({
              action: 'connect',
              challenge: ctx.query?.code_challenge,
              state: ctx.query?.state,
            });
            if (!change.success || ctx.query?.client_id !== 'electron') {
              throw new APIError('BAD_REQUEST', { message: 'Invalid client request.' });
            }
            await consumePasskeyChangeApproval({ ctx, ownerSession, change: change.data });
          }),
        },
      ],
    },
    endpoints: {
      electronToken,
      electronTransferUser,
      listConnectedClients: createAuthEndpoint('/clients/list', { method: 'GET' }, async (ctx) => {
        const { session, user } = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
        const sessions = await ctx.context.internalAdapter.listSessions(user.id, {
          onlyActiveSessions: true,
        });
        return ctx.json(
          sessions.map(({ id, userAgent, createdAt }) => ({
            id,
            userAgent: userAgent ?? null,
            createdAt,
            current: id === session.id,
          })),
        );
      }),
      disconnectClient: createAuthEndpoint(
        '/clients/disconnect',
        {
          method: 'POST',
          body: disconnectSchema.pick({ id: true }),
        },
        async (ctx) => {
          const ownerSession = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
          const { id } = ctx.body;
          if (id === ownerSession.session.id) {
            throw new APIError('BAD_REQUEST', { message: 'Sign out to disconnect this client.' });
          }
          await consumePasskeyChangeApproval({
            ctx,
            ownerSession,
            change: { action: 'disconnect', id },
          });
          await ctx.context.adapter.deleteMany({
            model: 'session',
            where: [
              { field: 'userId', value: ownerSession.user.id },
              { field: 'id', value: id },
            ],
          });
          return ctx.json({ success: true });
        },
      ),
    },
  };
}
