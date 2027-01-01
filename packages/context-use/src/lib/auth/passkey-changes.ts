import type { GenericEndpointContext } from '@better-auth/core';
import type { Passkey } from '@better-auth/passkey';
import { APIError, createAuthEndpoint, getAuthoritativeSessionFromCtx } from 'better-auth/api';
import { z } from 'zod';
import { MAX_CLIENT_NAME_LENGTH } from '#backend/models/client-name.ts';
import {
  OWNER_AUTHORIZATION_LIFETIME_MS,
  ownerPasskeyOptions,
  verifyOwnerAssertion,
} from './owner-passkey-approval.ts';
import { OWNER_USER_ID } from './owner-registration.ts';
import type { passkeyConfiguration } from './passkey-configuration.ts';

const APPROVAL_LIFETIME_MS = 300_000;
const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), registrationChallenge: z.base64url(), name: z.string() }),
  z.object({ action: z.literal('remove'), id: z.string().min(1) }),
]);
export type PasskeyChange = z.infer<typeof changeSchema>;

const clientChangePrefix = 'client:';
const PAIRING_VALUE_LENGTH = 43;
const pairingValue = z.base64url().length(PAIRING_VALUE_LENGTH);
export const connectSchema = z.object({
  action: z.literal('connect'),
  challenge: pairingValue,
  state: pairingValue,
});
export const disconnectSchema = z.object({
  action: z.literal('disconnect'),
  id: z.string().min(1),
});
export const clientNameSchema = z.string().trim().min(1).max(MAX_CLIENT_NAME_LENGTH);
export const renameSchema = z.object({
  action: z.literal('rename'),
  id: z.string().min(1),
  name: clientNameSchema,
});
const clientChangeSchema = z.discriminatedUnion('action', [
  connectSchema,
  disconnectSchema,
  renameSchema,
]);
type ClientChange = z.infer<typeof clientChangeSchema>;

const assertionSchema = z.object({
  id: z.base64url(),
  rawId: z.base64url(),
  type: z.literal('public-key'),
  response: z.object({
    clientDataJSON: z.base64url(),
    authenticatorData: z.base64url(),
    signature: z.base64url(),
    userHandle: z.string().optional(),
  }),
  clientExtensionResults: z.object({ appid: z.boolean().optional() }),
});

function approvalRequired() {
  return APIError.from('FORBIDDEN', {
    code: 'passkey_approval_required',
    message: 'Approve this change with an existing passkey and try again.',
  });
}

export function requireOwnerSession(
  session: Awaited<ReturnType<typeof getAuthoritativeSessionFromCtx>>,
) {
  if (session?.user.id !== OWNER_USER_ID) {
    throw APIError.from('UNAUTHORIZED', {
      code: 'owner_session_required',
      message: 'Sign in as the owner.',
    });
  }
  return session;
}

function changeKey(change: PasskeyChange | ClientChange) {
  switch (change.action) {
    case 'add':
      return JSON.stringify(['add', change.registrationChallenge, change.name]);
    case 'remove':
      return JSON.stringify(['remove', change.id]);
    case 'connect':
      return clientChangePrefix + JSON.stringify(['connect', change.challenge, change.state]);
    case 'rename':
      return clientChangePrefix + JSON.stringify(['rename', change.id, change.name]);
    case 'disconnect':
      return clientChangePrefix + JSON.stringify(['disconnect', change.id]);
  }
}

function clientAuthorizationKey(sessionId: string) {
  return `client-authorization:${sessionId}`;
}

function ownerCredential({
  ctx,
  ownerId,
  id,
}: {
  ctx: GenericEndpointContext;
  ownerId: string;
  id: string;
}) {
  return ctx.context.adapter.findOne<Passkey>({
    model: 'passkey',
    where: [
      { field: 'id', value: id },
      { field: 'userId', value: ownerId },
    ],
  });
}

async function grantChange({
  ctx,
  sessionId,
  change,
  credentialId,
  expiresAt,
}: {
  ctx: GenericEndpointContext;
  sessionId: string;
  change: string;
  credentialId: string;
  expiresAt: Date;
}) {
  const token = crypto.randomUUID();
  await ctx.context.internalAdapter.createVerificationValue({
    identifier: `passkey-change-grant:${sessionId}:${token}:${change}`,
    value: credentialId,
    expiresAt,
  });
  return { token };
}

export function passkeyChangeApproval(passkeys: ReturnType<typeof passkeyConfiguration>) {
  async function begin({
    ctx,
    owner: { session, user },
    change,
  }: {
    ctx: GenericEndpointContext;
    owner: ReturnType<typeof requireOwnerSession>;
    change: PasskeyChange | ClientChange;
  }) {
    const credentials = await ctx.context.adapter.findMany<Passkey>({
      model: 'passkey',
      where: [{ field: 'userId', value: user.id }],
    });
    if (!credentials.length) {
      throw approvalRequired();
    }
    const options = await ownerPasskeyOptions({
      rpID: passkeys.rpID,
      credentialIds: credentials.map((key) => key.credentialID),
    });
    await ctx.context.internalAdapter.createVerificationValue({
      identifier: `passkey-change-challenge:${session.id}:${options.challenge}`,
      value: changeKey(change),
      expiresAt: new Date(Date.now() + APPROVAL_LIFETIME_MS),
    });
    return options;
  }

  return {
    id: 'passkey-change-approval',
    endpoints: {
      beginPasskeyChange: createAuthEndpoint(
        '/passkey/begin-change',
        { method: 'POST', body: changeSchema },
        async (ctx) => {
          const owner = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
          return ctx.json(await begin({ ctx, owner, change: ctx.body }));
        },
      ),
      beginClientChange: createAuthEndpoint(
        '/clients/begin-change',
        { method: 'POST', body: clientChangeSchema },
        async (ctx) => {
          const owner = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
          const sessionId = owner.session.id;
          const authorization = await ctx.context.internalAdapter.findVerificationValue(
            clientAuthorizationKey(sessionId),
          );
          if (
            authorization &&
            authorization.expiresAt > new Date() &&
            (await ownerCredential({ ctx, ownerId: owner.user.id, id: authorization.value }))
          ) {
            return ctx.json(
              await grantChange({
                ctx,
                sessionId,
                change: changeKey(ctx.body),
                credentialId: authorization.value,
                expiresAt: authorization.expiresAt,
              }),
            );
          }
          return ctx.json({ options: await begin({ ctx, owner, change: ctx.body }) });
        },
      ),
      approvePasskeyChange: createAuthEndpoint(
        '/passkey/approve-change',
        {
          method: 'POST',
          body: z.object({ challenge: z.base64url(), assertion: assertionSchema }),
        },
        async (ctx) => {
          const { session, user } = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
          const { challenge, assertion } = ctx.body;
          const pending = await ctx.context.internalAdapter.consumeVerificationValue(
            `passkey-change-challenge:${session.id}:${challenge}`,
          );
          if (!pending) {
            throw approvalRequired();
          }
          const credential = await ctx.context.adapter.findOne<Passkey>({
            model: 'passkey',
            where: [
              { field: 'userId', value: user.id },
              { field: 'credentialID', value: assertion.id },
            ],
          });
          if (!credential) {
            throw approvalRequired();
          }
          const counter = await verifyOwnerAssertion({
            passkeys,
            challenge,
            assertion,
            credential: {
              credentialId: credential.credentialID,
              publicKey: credential.publicKey,
              counter: credential.counter,
            },
          });
          if (counter === null) {
            throw approvalRequired();
          }
          const updated = await ctx.context.adapter.updateMany({
            model: 'passkey',
            where: [
              { field: 'id', value: credential.id },
              { field: 'userId', value: user.id },
              { field: 'counter', value: credential.counter },
            ],
            update: { counter },
          });
          if (updated !== 1) {
            throw approvalRequired();
          }
          let expiresAt = pending.expiresAt;
          if (pending.value.startsWith(clientChangePrefix)) {
            expiresAt = new Date(Date.now() + OWNER_AUTHORIZATION_LIFETIME_MS);
            await ctx.context.internalAdapter.createVerificationValue({
              identifier: clientAuthorizationKey(session.id),
              value: credential.id,
              expiresAt,
            });
          }
          return ctx.json(
            await grantChange({
              ctx,
              sessionId: session.id,
              change: pending.value,
              credentialId: credential.id,
              expiresAt,
            }),
          );
        },
      ),
    },
  };
}

export async function consumePasskeyChangeApproval({
  ctx,
  ownerSession: { user, session },
  change,
}: {
  ctx: GenericEndpointContext;
  ownerSession: ReturnType<typeof requireOwnerSession>;
  change: PasskeyChange | ClientChange;
}) {
  const token = ctx.headers?.get('x-passkey-approval');
  if (!token || !z.uuid().safeParse(token).success) {
    throw approvalRequired();
  }
  const grant = await ctx.context.internalAdapter.consumeVerificationValue(
    `passkey-change-grant:${session.id}:${token}:${changeKey(change)}`,
  );
  if (!grant || !(await ownerCredential({ ctx, ownerId: user.id, id: grant.value }))) {
    throw approvalRequired();
  }
}
