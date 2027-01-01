import { expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContextUse } from '#backend/main.ts';
import { cloudUrl, cookies, register } from './support/hosted-owner.ts';
import { authPages } from './support/locations.ts';

const OK = 200;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;

test('a desktop deployment requires its setup code to claim the first passkey', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'cu-setup-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataDirectory, { recursive: true }));
  const code = crypto.randomUUID();
  const host = await createContextUse({
    dataDirectory: join(dataDirectory, 'cloud'),
    publicUrl: cloudUrl,
    authPages,
    ownerSetupHash: Bun.SHA256.hash(code, 'hex'),
  });
  resources.defer(host.close);
  const status = async () =>
    (await host.app.fetch(new Request(new URL('/api/owner-registration', cloudUrl)))).json();
  await register({ host, expected: FORBIDDEN });
  await register({ host, setupCode: 'wrong', expected: FORBIDDEN });
  expect(await status()).toEqual({ ownerRegistered: false, setupCodeRequired: true });
  await register({ host, setupCode: code });
  expect(await status()).toEqual({ ownerRegistered: true });
});

test('pairing requires a signed-in owner and issues one independent, revocable desktop session', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'cu-pair-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataDirectory, { recursive: true }));
  const cloud = await createContextUse({ dataDirectory, publicUrl: cloudUrl, authPages });
  resources.defer(cloud.close);
  const bytes = 32;
  const verifier = randomBytes(bytes).toString('base64url');
  const state = randomBytes(bytes).toString('base64url');
  const query = new URLSearchParams({
    client_id: 'electron',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const post = ({ path, cookie, body }: { path: string; cookie?: string; body: object }) =>
    cloud.app.fetch(
      new Request(new URL(`/api/auth/${path}`, cloudUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { origin: cloudUrl.origin, cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  const approve = (cookie?: string) =>
    post({ path: `electron/transfer-user?${query}`, cookie, body: {} });
  expect((await approve()).ok).toBe(false);
  const browser = await register({ host: cloud });
  const approval = await approve(browser);
  expect(approval.status).toBe(OK);
  const { electron_authorization_code: token } = await approval.json();
  const exchange = () =>
    post({ path: 'electron/token', body: { token, state, code_verifier: verifier } });
  const desktop = await exchange();
  expect(desktop.status).toBe(OK);
  const cookie = cookies(desktop);
  expect(cookie).toContain('__Secure-better-auth.session_token=');
  expect((await exchange()).ok).toBe(false);
  const pages = (cookie: string) =>
    cloud.app.fetch(new Request(new URL('/api/pages', cloudUrl), { headers: { cookie } }));
  expect((await pages(cookie)).status).toBe(OK);
  expect(
    (
      await post({
        path: 'revoke-session',
        cookie: browser,
        body: { token: (await desktop.json()).token },
      })
    ).status,
  ).toBe(OK);
  expect((await pages(cookie)).status).toBe(UNAUTHORIZED);
  expect((await pages(browser)).status).toBe(OK);
});
