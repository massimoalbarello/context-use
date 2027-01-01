import { expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { createContextUse } from '#backend/main.ts';
import { MAX_CLIENT_NAME_LENGTH } from '#backend/models/client-name.ts';
import { cloudUrl, cookies, register } from './support/hosted-owner.ts';
import { authPages } from './support/locations.ts';
import { testPasskey } from './support/test-passkey.ts';

const OK = 200;
const NOT_FOUND = 404;
const BAD_REQUEST = 400;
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

test('an older owner session can list clients and approve client changes without signing in again', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'cu-pair-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataDirectory, { recursive: true }));
  const cloud = await createContextUse({ dataDirectory, publicUrl: cloudUrl, authPages });
  resources.defer(cloud.close);
  const database = await createSqliteDatabase({ dataFolder: dataDirectory });
  resources.defer(() => database.close());
  const device = testPasskey(cloudUrl.hostname);
  const browser = await register({ host: cloud, device, clientName: 'Phone' });
  const old = '2020-01-01T00:00:00.000Z';
  await database`update "auth_session" set "createdAt" = ${old}`;
  const bytes = 32;
  const verifier = randomBytes(bytes).toString('base64url');
  const state = randomBytes(bytes).toString('base64url');
  const query = new URLSearchParams({
    client_id: 'electron',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const post = ({
    path,
    cookie,
    body,
    grant,
    clientName,
  }: {
    path: string;
    cookie?: string;
    body: object;
    grant?: string;
    clientName?: string;
  }) =>
    cloud.app.fetch(
      new Request(new URL(`/api/auth/${path}`, cloudUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(clientName ? { 'x-context-client-name': encodeURIComponent(clientName) } : {}),
          ...(grant ? { 'x-passkey-approval': grant } : {}),
          ...(cookie ? { origin: cloudUrl.origin, cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  const get = (path: string) =>
    cloud.app.fetch(
      new Request(new URL(`/api/auth/${path}`, cloudUrl), { headers: { cookie: browser } }),
    );
  expect((await get('list-sessions')).status).toBe(NOT_FOUND);
  const initial = await get('clients/list');
  expect(initial.status).toBe(OK);
  const [current] = await initial.json();
  expect(current).toEqual({
    id: expect.any(String),
    createdAt: old,
    current: true,
    name: 'Phone',
    userAgent: expect.anything(),
  });
  const path = `electron/transfer-user?${query}`;
  expect((await post({ path, body: {} })).status).toBe(UNAUTHORIZED);
  expect((await post({ path, cookie: browser, body: {} })).status).toBe(FORBIDDEN);
  const connect = { action: 'connect', state, challenge: query.get('code_challenge') };
  const begin = async ({ cookie, body }: { cookie: string; body: object }) => {
    const response = await post({ path: 'clients/begin-change', cookie, body });
    expect(response.status).toBe(OK);
    return response.json();
  };
  const { options } = await begin({ cookie: browser, body: connect });
  expect(options.userVerification).toBe('required');
  const assertion = device.authentication({
    origin: cloudUrl.origin,
    challenge: options.challenge,
  });
  const verify = () =>
    post({
      path: 'passkey/approve-change',
      cookie: browser,
      body: { challenge: options.challenge, assertion },
    });
  const started = Date.now();
  const verified = await verify();
  const finished = Date.now();
  expect(verified.status).toBe(OK);
  const { token: grant } = await verified.json();
  expect((await verify()).status).toBe(FORBIDDEN);
  const other = new URLSearchParams(query);
  other.set('state', randomBytes(bytes).toString('base64url'));
  expect(
    (await post({ path: `electron/transfer-user?${other}`, cookie: browser, body: {}, grant }))
      .status,
  ).toBe(FORBIDDEN);
  const approve = () => post({ path, cookie: browser, body: {}, grant });
  const approval = await approve();
  expect((await approve()).status).toBe(FORBIDDEN);
  expect(approval.status).toBe(OK);
  const { electron_authorization_code: token } = await approval.json();
  const exchange = () =>
    post({
      path: 'electron/token',
      clientName: '  Café 💻  ',
      body: { token, state, code_verifier: verifier },
    });
  const desktop = await exchange();
  expect(desktop.status).toBe(OK);
  const cookie = cookies(desktop);
  expect(cookie).toContain('__Secure-better-auth.session_token=');
  expect((await exchange()).ok).toBe(false);
  const pages = (cookie: string) =>
    cloud.app.fetch(new Request(new URL('/api/pages', cloudUrl), { headers: { cookie } }));
  expect((await pages(cookie)).status).toBe(OK);
  const sessions = await (await get('clients/list')).json();
  expect(sessions).toHaveLength(2);
  const [{ id }] = sessions.filter((client: { current: boolean }) => !client.current);
  expect(sessions).toContainEqual(expect.objectContaining({ id, name: 'Café 💻' }));
  const rename = ({ name, grant }: { name: string; grant?: string }) =>
    post({ path: 'clients/rename', body: { id, name }, cookie: browser, grant });
  expect((await rename({ name: '   ' })).status).toBe(BAD_REQUEST);
  expect((await rename({ name: 'x'.repeat(MAX_CLIENT_NAME_LENGTH + 1) })).status).toBe(BAD_REQUEST);
  expect((await rename({ name: 'Studio' })).status).toBe(FORBIDDEN);
  const renameRequest = { action: 'rename', id, name: 'Studio' };
  const { token: renameGrant } = await begin({ cookie: browser, body: renameRequest });
  expect((await rename({ name: 'Other', grant: renameGrant })).status).toBe(FORBIDDEN);
  expect(await (await get('clients/list')).json()).toEqual(sessions);
  expect((await rename({ name: '  Studio  ', grant: renameGrant })).status).toBe(OK);
  expect((await rename({ name: 'Studio', grant: renameGrant })).status).toBe(FORBIDDEN);
  expect(await (await get('clients/list')).json()).toContainEqual(
    expect.objectContaining({ id, name: 'Studio' }),
  );
  const target = { action: 'disconnect', id };
  const { token: revoke } = await begin({ cookie: browser, body: target });
  expect(revoke).toBeString();
  expect((await begin({ cookie, body: connect })).options.challenge).toBeString();
  const another = await begin({ cookie: browser, body: connect });
  expect((await post({ path, cookie, body: {}, grant: another.token })).status).toBe(FORBIDDEN);
  const passkeyChange = await post({
    path: 'passkey/begin-change',
    cookie: browser,
    body: { action: 'remove', id: device.id },
  });
  expect((await passkeyChange.json()).challenge).toBeString();
  const disconnect = (input: { cookie: string; grant?: string }) =>
    post({ path: 'clients/disconnect', body: { id }, ...input });
  expect((await disconnect({ cookie: browser })).status).toBe(FORBIDDEN);
  expect(
    (
      await post({
        path: 'clients/disconnect',
        cookie: browser,
        body: { id: current.id },
        grant: revoke,
      })
    ).status,
  ).toBe(BAD_REQUEST);
  for (const raw of ['revoke-session', 'revoke-other-sessions', 'revoke-sessions']) {
    expect((await post({ path: raw, cookie: browser, body: {} })).status).toBe(NOT_FOUND);
  }
  expect((await pages(cookie)).status).toBe(OK);
  expect((await disconnect({ cookie: browser, grant: revoke })).status).toBe(OK);
  expect((await disconnect({ cookie: browser, grant: revoke })).status).toBe(FORBIDDEN);
  const stale = await begin({ cookie: browser, body: renameRequest });
  expect((await rename({ name: 'Studio', grant: stale.token })).status).toBe(NOT_FOUND);
  expect(await (await get('clients/list')).json()).toEqual([current]);
  const [authorization] =
    await database`select "id", "expiresAt" from "auth_verification" where "identifier" like 'client-authorization:%'`;
  const lifetime = 120_000;
  const expiry = Date.parse(authorization.expiresAt);
  expect(expiry).toBeGreaterThanOrEqual(started + lifetime);
  expect(expiry).toBeLessThanOrEqual(finished + lifetime);
  await database`update "auth_verification" set "expiresAt" = ${old} where "id" = ${authorization.id}`;
  expect((await begin({ cookie: browser, body: connect })).options.challenge).toBeString();
  expect((await pages(cookie)).status).toBe(UNAUTHORIZED);
  expect((await pages(browser)).status).toBe(OK);
});
