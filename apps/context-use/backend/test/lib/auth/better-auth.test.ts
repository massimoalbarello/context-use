import { describe, expect, test } from 'bun:test';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import type { SQL } from 'bun';
import { Elysia, StatusMap } from 'elysia';
import { createAuth, mcpServerUrl } from '#backend/lib/auth/better-auth.ts';
import { OWNER_DISPLAY_NAME, OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import type { PasskeyChange } from '#backend/lib/auth/passkey-changes.ts';
import { createAuthController } from '#backend/routes/api/auth/controller.ts';
import { createAuthDiscoveryController } from '#backend/routes/auth-discovery/controller.ts';
import { authPages } from '../../../../server/locations.ts';
import { testPasskey } from '../../support/test-passkey.ts';
import { withAuthTestDatabase } from './auth-test-database.ts';

const AUTH_ORIGIN = 'http://localhost:3000';
const OK_STATUS = 200;
const TEST_SECRET = 'test-secret-at-least-thirty-two-characters';

test('the MCP server URL uses the configured public origin', () => {
  expect(mcpServerUrl({ baseUrl: new URL('https://context-use.nibrun.app/dashboard') })).toBe(
    'https://context-use.nibrun.app/mcp',
  );
});

describe('passkey-only authentication', () => {
  test('generates first-owner registration options with required verification', async () => {
    await withAuthTestDatabase({
      run: async (database) => {
        const auth = createAuth({
          authPages,
          getMcpAuthorizationId: async () => null,
          database,
          baseUrl: new URL(AUTH_ORIGIN),
          secret: TEST_SECRET,
          fetchClientMetadataResource: async () => new Response(null, { status: 503 }),
        });
        const response = await auth.handler(
          new Request(
            `${AUTH_ORIGIN}/api/auth/passkey/generate-register-options?name=Primary%20passkey`,
            { headers: { origin: AUTH_ORIGIN } },
          ),
        );

        expect(response.status).toBe(OK_STATUS);
        expect(response.headers.get('set-cookie')).toContain('better-auth-passkey');
        expect(await response.json()).toMatchObject({
          rp: { name: 'Context Use', id: 'localhost' },
          user: { name: 'Primary passkey', displayName: OWNER_DISPLAY_NAME },
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
          },
        });
      },
    });
  });
});

const NIBRUN_HOSTNAME = 'context-use-test.nibrun.app';
const NIBRUN_ORIGIN = `https://${NIBRUN_HOSTNAME}`;
const CUSTOM_ORIGIN = 'https://knowledge.example.com';
const REPLACEMENT_ORIGIN = 'https://notes.example.org';

function authApp({
  database,
  baseUrl,
  nibrunHostname,
}: {
  database: SQL;
  baseUrl: string;
  nibrunHostname?: string;
}) {
  const auth = createAuth({
    authPages,
    getMcpAuthorizationId: async () => null,
    database,
    baseUrl: new URL(baseUrl),
    nibrunHostname,
    secret: TEST_SECRET,
    fetchClientMetadataResource: async () => new Response(null, { status: 503 }),
  });
  return new Elysia()
    .use(createAuthDiscoveryController({ auth }))
    .group('/api', (app) => app.use(createAuthController({ auth })));
}

type AuthApp = ReturnType<typeof authApp>;

function challengeCookie(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

async function register({
  app,
  passkey,
  origin,
}: {
  app: AuthApp;
  passkey: ReturnType<typeof testPasskey>;
  origin: string;
}) {
  const options = await app.handle(
    new Request(`${origin}/api/auth/passkey/generate-register-options?name=Primary%20passkey`, {
      headers: { origin },
    }),
  );
  expect(options.status).toBe(OK_STATUS);
  const body = await options.json();
  expect(body.rp.id).toBe(NIBRUN_HOSTNAME);
  const verification = await app.handle(
    new Request(`${origin}/api/auth/passkey/verify-registration`, {
      method: 'POST',
      headers: { origin, cookie: challengeCookie(options), 'content-type': 'application/json' },
      body: JSON.stringify({
        response: passkey.registration({ origin, challenge: body.challenge }),
        createSession: true,
      }),
    }),
  );
  expect(verification.status).toBe(OK_STATUS);
  expect(
    verification.headers.getSetCookie().some((cookie) => cookie.includes('session_token')),
  ).toBe(true);
  return challengeCookie(verification);
}

async function authenticate({
  app,
  passkey,
  origin,
  signedOrigin = origin,
}: {
  app: AuthApp;
  passkey: ReturnType<typeof testPasskey>;
  origin: string;
  signedOrigin?: string;
}) {
  const options = await app.handle(
    new Request(`${origin}/api/auth/passkey/generate-authenticate-options`, {
      headers: { origin },
    }),
  );
  expect(options.status).toBe(OK_STATUS);
  const body = await options.json();
  expect(body.rpId).toBe(NIBRUN_HOSTNAME);
  return app.handle(
    new Request(`${origin}/api/auth/passkey/verify-authentication`, {
      method: 'POST',
      headers: { origin, cookie: challengeCookie(options), 'content-type': 'application/json' },
      body: JSON.stringify({
        response: passkey.authentication({ origin: signedOrigin, challenge: body.challenge }),
      }),
    }),
  );
}

function passkeySettings({
  app,
  origin,
  cookie,
}: {
  app: AuthApp;
  origin: string;
  cookie: string;
}) {
  const post = ({
    path,
    body,
    token,
    cookies = cookie,
  }: {
    path: string;
    body: unknown;
    token?: string;
    cookies?: string;
  }) =>
    app.handle(
      new Request(`${origin}/api/auth/passkey/${path}`, {
        method: 'POST',
        headers: {
          origin,
          cookie: cookies,
          'content-type': 'application/json',
          ...(token && { 'x-passkey-approval': token }),
        },
        body: JSON.stringify(body),
      }),
    );

  async function begin(change: PasskeyChange) {
    const response = await post({ path: 'begin-change', body: change });
    expect(response.status).toBe(OK_STATUS);
    const options = await response.json();
    expect(options).toMatchObject({ rpId: NIBRUN_HOSTNAME, userVerification: 'required' });
    return options.challenge as string;
  }
  function complete(body: { challenge: string; assertion: AuthenticationResponseJSON }) {
    return post({ path: 'approve-change', body });
  }
  async function approve({
    change,
    signer,
  }: {
    change: PasskeyChange;
    signer: ReturnType<typeof testPasskey>;
  }) {
    const challenge = await begin(change);
    const response = await complete({
      challenge,
      assertion: signer.authentication({ origin, challenge }),
    });
    expect(response.status).toBe(OK_STATUS);
    return (await response.json()).token as string;
  }

  return {
    begin,
    complete,
    approve,
    async addition(passkey: ReturnType<typeof testPasskey>) {
      const name = 'Additional passkey';
      const options = await app.handle(
        new Request(
          `${origin}/api/auth/passkey/generate-register-options?name=${encodeURIComponent(name)}`,
          {
            headers: { origin, cookie },
          },
        ),
      );
      expect(options.status).toBe(OK_STATUS);
      const { challenge } = await options.json();
      return {
        change: { action: 'add' as const, registrationChallenge: challenge, name },
        register: ({ token, createSession }: { token?: string; createSession?: boolean } = {}) =>
          post({
            path: 'verify-registration',
            token,
            cookies: `${cookie}; ${challengeCookie(options)}`,
            body: { name, createSession, response: passkey.registration({ origin, challenge }) },
          }),
      };
    },
    remove: ({ id, token }: { id: string; token?: string }) =>
      post({ path: 'delete-passkey', body: { id }, token }),
  };
}

test('a passkey survives adding, replacing and removing a custom domain after signup', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const passkey = testPasskey(NIBRUN_HOSTNAME);
      await register({
        app: authApp({ database, baseUrl: NIBRUN_ORIGIN, nibrunHostname: NIBRUN_HOSTNAME }),
        passkey,
        origin: NIBRUN_ORIGIN,
      });
      for (const origin of [CUSTOM_ORIGIN, REPLACEMENT_ORIGIN, NIBRUN_ORIGIN]) {
        const app = authApp({ database, baseUrl: origin, nibrunHostname: NIBRUN_HOSTNAME });
        for (const loginOrigin of new Set([origin, NIBRUN_ORIGIN])) {
          const response = await authenticate({ app, passkey, origin: loginOrigin });
          expect(response.status).toBe(OK_STATUS);
          const cookie = challengeCookie(response);
          const session = await app.handle(
            new Request(`${loginOrigin}/api/auth/get-session`, {
              headers: { cookie },
            }),
          );
          expect((await session.json()).user.id).toBe(OWNER_USER_ID);
        }
        const discovery = await app.handle(
          new Request(`${NIBRUN_ORIGIN}/.well-known/webauthn`, {
            headers: {
              origin: 'https://untrusted.example',
              'x-forwarded-host': 'untrusted.example',
            },
          }),
        );
        expect(discovery.status).toBe(OK_STATUS);
        expect(discovery.headers.get('content-type')).toContain('application/json');
        expect(discovery.headers.get('cache-control')).toBe('no-store');
        expect(await discovery.json()).toEqual({ origins: [...new Set([NIBRUN_ORIGIN, origin])] });
      }
      const passkeys = await database<
        { credentialID: string }[]
      >`select "credentialID" from "auth_passkey"`;
      expect(passkeys).toEqual([{ credentialID: passkey.id }]);
    },
  });
});

test('signup on a custom domain produces a passkey that also signs in on the original nibrun domain', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const app = authApp({ database, baseUrl: CUSTOM_ORIGIN, nibrunHostname: NIBRUN_HOSTNAME });
      const passkey = testPasskey(NIBRUN_HOSTNAME);
      await register({ app, passkey, origin: CUSTOM_ORIGIN });
      expect((await authenticate({ app, passkey, origin: NIBRUN_ORIGIN })).status).toBe(OK_STATUS);
    },
  });
});

test('claimed instances require an enrolled owner passkey to approve the specific registration', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const origin = CUSTOM_ORIGIN;
      const app = authApp({ database, baseUrl: origin, nibrunHostname: NIBRUN_HOSTNAME });
      const primary = testPasskey(NIBRUN_HOSTNAME);
      const additional = testPasskey(NIBRUN_HOSTNAME);
      const cookie = await register({ app, passkey: primary, origin });
      const settings = passkeySettings({ app, origin, cookie });
      const unapproved = await settings.addition(additional);
      expect((await unapproved.register({ createSession: true })).status).toBe(StatusMap.Forbidden);

      const addition = await settings.addition(additional);
      for (const sign of [
        (challenge: string) => additional.authentication({ origin, challenge }),
        (challenge: string) => primary.authentication({ origin, challenge, flags: 1 }),
        (challenge: string) => primary.authentication({ origin: REPLACEMENT_ORIGIN, challenge }),
      ]) {
        const challenge = await settings.begin(addition.change);
        expect((await settings.complete({ challenge, assertion: sign(challenge) })).status).toBe(
          StatusMap.Forbidden,
        );
      }
      const token = await settings.approve({ change: addition.change, signer: primary });
      const differentRegistration = await settings.addition(additional);
      expect((await differentRegistration.register({ token })).status).toBe(StatusMap.Forbidden);
      expect(
        await database<{ credentialID: string }[]>`select "credentialID" from "auth_passkey"`,
      ).toEqual([{ credentialID: primary.id }]);
      expect((await addition.register({ token, createSession: true })).status).toBe(OK_STATUS);
      expect((await authenticate({ app, passkey: additional, origin: NIBRUN_ORIGIN })).status).toBe(
        OK_STATUS,
      );
    },
  });
});

test('removal approval is single-use and bound to the owner session and selected passkey', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const origin = NIBRUN_ORIGIN;
      const app = authApp({ database, baseUrl: origin, nibrunHostname: NIBRUN_HOSTNAME });
      const primary = testPasskey(NIBRUN_HOSTNAME);
      const cookie = await register({ app, passkey: primary, origin });
      const settings = passkeySettings({ app, origin, cookie });
      const addition = await settings.addition(testPasskey(NIBRUN_HOSTNAME));
      const addToken = await settings.approve({ change: addition.change, signer: primary });
      const registered = await addition.register({ token: addToken });
      expect(registered.status).toBe(OK_STATUS);
      const { id } = await registered.json();
      const [ownerKey] = await database<
        { id: string }[]
      >`select "id" from "auth_passkey" where "credentialID" = ${primary.id}`;

      expect(ownerKey).toBeDefined();
      expect((await settings.remove({ id })).status).toBe(StatusMap.Forbidden);
      const otherLogin = await authenticate({ app, passkey: primary, origin });
      const otherSession = passkeySettings({ app, origin, cookie: challengeCookie(otherLogin) });
      const change = { action: 'remove' as const, id };
      const challenge = await settings.begin(change);
      const proof = { challenge, assertion: primary.authentication({ origin, challenge }) };
      expect((await otherSession.complete(proof)).status).toBe(StatusMap.Forbidden);
      const approval = await settings.complete(proof);
      expect(approval.status).toBe(OK_STATUS);
      const { token } = await approval.json();
      expect((await settings.complete(proof)).status).toBe(StatusMap.Forbidden);
      expect((await otherSession.remove({ id, token })).status).toBe(StatusMap.Forbidden);
      expect((await settings.remove({ id: ownerKey!.id, token })).status).toBe(StatusMap.Forbidden);
      const unrelatedAddition = await settings.addition(testPasskey(NIBRUN_HOSTNAME));
      expect((await unrelatedAddition.register({ token })).status).toBe(StatusMap.Forbidden);
      expect(await database<{ id: string }[]>`select "id" from "auth_passkey"`).toHaveLength(2);
      const removals = await Promise.all([
        settings.remove({ id, token }),
        settings.remove({ id, token }),
      ]);
      expect(removals.map((response) => response.status).sort()).toEqual([
        OK_STATUS,
        StatusMap.Forbidden,
      ]);
      expect(await database<{ id: string }[]>`select "id" from "auth_passkey"`).toEqual([
        { id: ownerKey!.id },
      ]);
    },
  });
});

test('fresh approval is required again when a challenge or its grant expires', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const origin = NIBRUN_ORIGIN;
      const app = authApp({ database, baseUrl: origin, nibrunHostname: NIBRUN_HOSTNAME });
      const primary = testPasskey(NIBRUN_HOSTNAME);
      const cookie = await register({ app, passkey: primary, origin });
      const settings = passkeySettings({ app, origin, cookie });
      const [{ id }] = await database<[{ id: string }]>`select "id" from "auth_passkey"`;
      const change = { action: 'remove' as const, id };
      const challenge = await settings.begin(change);
      await database`update "auth_verification" set "expiresAt" = ${new Date(0).toISOString()}`;
      const proof = { challenge, assertion: primary.authentication({ origin, challenge }) };
      expect((await settings.complete(proof)).status).toBe(StatusMap.Forbidden);
      const token = await settings.approve({ change, signer: primary });
      await database`update "auth_verification" set "expiresAt" = ${new Date(0).toISOString()}`;
      expect((await settings.remove({ id, token })).status).toBe(StatusMap.Forbidden);
      expect(await database<{ id: string }[]>`select "id" from "auth_passkey"`).toEqual([{ id }]);
    },
  });
});

test('concurrent approved removals retain the final sign-in credential', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const origin = NIBRUN_ORIGIN;
      const app = authApp({ database, baseUrl: origin, nibrunHostname: NIBRUN_HOSTNAME });
      const primary = testPasskey(NIBRUN_HOSTNAME);
      const additional = testPasskey(NIBRUN_HOSTNAME);
      const cookie = await register({ app, passkey: primary, origin });
      const settings = passkeySettings({ app, origin, cookie });
      const addition = await settings.addition(additional);
      const addToken = await settings.approve({ change: addition.change, signer: primary });
      expect((await addition.register({ token: addToken })).status).toBe(OK_STATUS);
      const keys = await database<
        { id: string; credentialID: string }[]
      >`select "id", "credentialID" from "auth_passkey"`;
      expect(keys).toHaveLength(2);
      const approved = await Promise.all(
        keys.map(async ({ id, credentialID }) => ({
          id,
          token: await settings.approve({
            change: { action: 'remove', id },
            signer: credentialID === primary.id ? primary : additional,
          }),
        })),
      );
      const removals = await Promise.all(approved.map(settings.remove));
      expect(removals.map((response) => response.status).sort()).toEqual([
        OK_STATUS,
        StatusMap['Bad Request'],
      ]);
      expect(await removals.find((response) => !response.ok)?.json()).toMatchObject({
        code: 'last_passkey',
      });
      const retained = await database<
        { credentialID: string }[]
      >`select "credentialID" from "auth_passkey"`;
      expect(retained).toHaveLength(1);
      const passkey = retained[0]!.credentialID === primary.id ? primary : additional;
      expect((await authenticate({ app, passkey, origin })).status).toBe(OK_STATUS);
    },
  });
});

test('signed assertions from a removed or unconfigured origin are rejected', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const passkey = testPasskey(NIBRUN_HOSTNAME);
      await register({
        app: authApp({ database, baseUrl: CUSTOM_ORIGIN, nibrunHostname: NIBRUN_HOSTNAME }),
        passkey,
        origin: CUSTOM_ORIGIN,
      });
      const app = authApp({
        database,
        baseUrl: REPLACEMENT_ORIGIN,
        nibrunHostname: NIBRUN_HOSTNAME,
      });
      for (const signedOrigin of [CUSTOM_ORIGIN, 'https://untrusted.example']) {
        const response = await authenticate({
          app,
          passkey,
          origin: REPLACEMENT_ORIGIN,
          signedOrigin,
        });
        expect(response.status).toBe(StatusMap['Bad Request']);
        expect(await response.json()).toMatchObject({ code: 'AUTHENTICATION_FAILED' });
        expect(
          response.headers.getSetCookie().some((cookie) => cookie.includes('session_token')),
        ).toBe(false);
      }
      const users = await database<{ count: number }[]>`select count(*) as count from "auth_user"`;
      expect(users).toEqual([{ count: 1 }]);
    },
  });
});

test('non-nibrun deployments keep the configured origin as their passkey identity', async () => {
  await withAuthTestDatabase({
    run: async (database) => {
      const app = authApp({ database, baseUrl: CUSTOM_ORIGIN });
      const response = await app.handle(
        new Request(`${CUSTOM_ORIGIN}/api/auth/passkey/generate-register-options`, {
          headers: { origin: CUSTOM_ORIGIN },
        }),
      );
      expect((await response.json()).rp.id).toBe(new URL(CUSTOM_ORIGIN).hostname);
      const discovery = await app.handle(new Request(`${CUSTOM_ORIGIN}/.well-known/webauthn`));
      expect(await discovery.json()).toEqual({ origins: [CUSTOM_ORIGIN] });
    },
  });
});
