import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContextUse, createLocalWorkspace } from '#backend/main.ts';
import { cloudUrl, register } from './support/hosted-owner.ts';
import { authPages } from './support/locations.ts';

const OK = 200;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const publicUrl = new URL('http://127.0.0.1:38767');

test('the private local channel opens without registration and never claims a hosted owner', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'cu-owner-'));
  const options = { dataDirectory, publicUrl, authPages };
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataDirectory, { recursive: true }));
  const app = await createLocalWorkspace(options);
  resources.defer(app.close);

  for (const path of [
    '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server/api/auth',
  ]) {
    expect((await app.agent(new Request(new URL(path, publicUrl)))).status).toBe(OK);
  }
  const pages = new Request(new URL('/api/pages', publicUrl));
  expect((await app.dashboard(pages)).status).toBe(OK);
  expect((await app.agent(pages)).status).toBe(NOT_FOUND);
  expect(
    (await app.agent(new Request(new URL('/mcp', publicUrl), { method: 'POST' }))).status,
  ).toBe(UNAUTHORIZED);
  for (const path of [
    '/api/owner-registration',
    '/api/auth/passkey/generate-register-options',
    '/api/api-keys',
    '/api/syncs/managed',
    '/api/face-recognition/settings',
    '/public',
  ]) {
    expect((await app.dashboard(new Request(new URL(path, publicUrl)))).status).toBe(NOT_FOUND);
  }
  expect(
    (await app.dashboard(new Request(pages, { headers: { origin: cloudUrl.origin } }))).status,
  ).toBe(FORBIDDEN);
  await app.close();
  const reopened = await createLocalWorkspace(options);
  resources.defer(reopened.close);
  expect(reopened.workspaceId).toBe(app.workspaceId);
  await reopened.close();
  await expect(createContextUse(options)).rejects.toThrow('registration state');
  const hosted = await createContextUse({
    ...options,
    dataDirectory: join(dataDirectory, 'cloud'),
    publicUrl: cloudUrl,
  });
  resources.defer(hosted.close);
  await register({ host: hosted });
  await hosted.close();
  await expect(
    createLocalWorkspace({ ...options, dataDirectory: join(dataDirectory, 'cloud') }),
  ).rejects.toThrow('registration state');
});
