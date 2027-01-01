import { electron } from '@better-auth/electron';
import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
} from 'better-auth/api';
import {
  clientNameSchema,
  connectSchema,
  consumePasskeyChangeApproval,
  disconnectSchema,
  renameSchema,
  requireOwnerSession,
} from './passkey-changes.ts';

function connectionName(encoded: string) {
  try {
    return clientNameSchema.parse(decodeURIComponent(encoded));
  } catch {
    throw new APIError('BAD_REQUEST', { message: 'Invalid client name.' });
  }
}

export function clientSessions() {
  // Register only explicit pairing and exchange. The Electron sign-in hooks can
  // otherwise issue transfer codes independently of a reviewed client change.
  const { electronToken, electronTransferUser } = electron().endpoints;
  return {
    id: 'client-sessions',
    schema: {
      session: { fields: { clientName: { type: 'string', required: false, input: false } } },
    },
    init() {
      return {
        options: {
          databaseHooks: {
            session: {
              create: {
                before(...args) {
                  const [session, ctx] = args;
                  const encoded = ctx?.headers?.get('x-context-client-name');
                  return Promise.resolve(
                    encoded == null
                      ? undefined
                      : { data: { ...session, clientName: connectionName(encoded) } },
                  );
                },
              },
            },
          },
        },
      };
    },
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
          sessions.map((client) => ({
            id: client.id,
            name:
              'clientName' in client && typeof client.clientName === 'string'
                ? client.clientName
                : null,
            userAgent: client.userAgent ?? null,
            createdAt: client.createdAt,
            current: client.id === session.id,
          })),
        );
      }),
      renameClient: createAuthEndpoint(
        '/clients/rename',
        {
          method: 'POST',
          body: renameSchema.omit({ action: true }),
        },
        async (ctx) => {
          const ownerSession = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
          await consumePasskeyChangeApproval({
            ctx,
            ownerSession,
            change: { action: 'rename', ...ctx.body },
          });
          const changed = await ctx.context.adapter.updateMany({
            model: 'session',
            where: [
              { field: 'userId', value: ownerSession.user.id },
              { field: 'id', value: ctx.body.id },
              { field: 'expiresAt', operator: 'gt', value: new Date() },
            ],
            update: { clientName: ctx.body.name },
          });
          if (changed !== 1) {
            throw new APIError('NOT_FOUND', { message: 'Client not found.' });
          }
          return ctx.json({ success: true });
        },
      ),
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
  } satisfies BetterAuthPlugin;
}
