import type { GenericEndpointContext } from '@better-auth/core';
import type { Passkey } from '@better-auth/passkey';
import { APIError, createAuthEndpoint, getAuthoritativeSessionFromCtx } from 'better-auth/api';
import { z } from 'zod';
import { ownerPasskeyOptions, verifyOwnerAssertion } from './owner-passkey-approval.ts';
import { OWNER_USER_ID } from './owner-registration.ts';
import type { passkeyConfiguration } from './passkey-configuration.ts';

const APPROVAL_LIFETIME_MS = 300_000;
const changeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), registrationChallenge: z.base64url(), name: z.string() }),
  z.object({ action: z.literal('remove'), id: z.string().min(1) }),
]);
export type PasskeyChange = z.infer<typeof changeSchema>;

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

function changeKey(change: PasskeyChange) {
  return JSON.stringify(
    change.action === 'add'
      ? ['add', change.registrationChallenge, change.name]
      : ['remove', change.id],
  );
}

export function passkeyChangeApproval(passkeys: ReturnType<typeof passkeyConfiguration>) {
  return {
    id: 'passkey-change-approval',
    endpoints: {
      beginPasskeyChange: createAuthEndpoint(
        '/passkey/begin-change',
        {
          method: 'POST',
          body: changeSchema,
        },
        async (ctx) => {
          const { session, user } = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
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
            value: changeKey(ctx.body),
            expiresAt: new Date(Date.now() + APPROVAL_LIFETIME_MS),
          });
          return ctx.json(options);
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
          const token = crypto.randomUUID();
          await ctx.context.internalAdapter.createVerificationValue({
            identifier: `passkey-change-grant:${session.id}:${token}:${pending.value}`,
            value: credential.id,
            expiresAt: pending.expiresAt,
          });
          return ctx.json({ token });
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
  change: PasskeyChange;
}) {
  const token = ctx.headers?.get('x-passkey-approval');
  if (!token || !z.uuid().safeParse(token).success) {
    throw approvalRequired();
  }
  const grant = await ctx.context.internalAdapter.consumeVerificationValue(
    `passkey-change-grant:${session.id}:${token}:${changeKey(change)}`,
  );
  if (
    !grant ||
    !(await ctx.context.adapter.findOne({
      model: 'passkey',
      where: [
        { field: 'id', value: grant.value },
        { field: 'userId', value: user.id },
      ],
    }))
  ) {
    throw approvalRequired();
  }
}
