import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { createContextUse, createLocalArchive, createLocalWorkspace } from '#backend/main.ts';
import { cloudUrl, register } from './support/hosted-owner.ts';
import { authPages } from './support/locations.ts';

const CREATED = 201;
const publicUrl = new URL('http://127.0.0.1:38767');

function write({ path, body }: { path: string; body: unknown }) {
  return new Request(new URL(path, publicUrl), {
    method: 'POST',
    headers: { origin: publicUrl.origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('local ZIP boots only as a protected hosted snapshot and preserves history', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cu-transfer-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(root, { recursive: true }));
  const dataDirectory = join(root, 'local');
  const options = { dataDirectory, publicUrl, authPages };
  const local = await createLocalWorkspace(options);
  resources.defer(local.close);
  expect(await local.isEmpty()).toBe(true);
  const form = new FormData();
  const content = 'Attached document';
  form.set('name', 'Source');
  const sourceCreatedAt = '2021-08-02T23:25:00.555Z';
  form.set('sourceCreatedAt', sourceCreatedAt);
  form.set('file', new File([content], 'source.txt'));
  form.set('changeMessage', 'Save the attachment');
  const asset = await local.dashboard(
    new Request(new URL('/api/assets', publicUrl), {
      method: 'POST',
      headers: { origin: publicUrl.origin },
      body: form,
    }),
  );
  expect(asset.status).toBe(CREATED);
  const { readableId } = await asset.json();
  expect(await local.isEmpty()).toBe(false);
  expect(
    (
      await local.dashboard(
        write({
          path: '/api/profile',
          body: {
            name: 'Ada',
            description: 'Researcher',
            changeMessage: 'Set up profile',
          },
        }),
      )
    ).status,
  ).toBe(CREATED);
  for (const title of ['First', 'Second']) {
    const result = await local.dashboard(
      write({
        path: '/api/pages',
        body: {
          markdown: `# ${title}\n\nPersistent body`,
          changeMessage: 'Create page',
        },
      }),
    );
    expect(result.status).toBe(CREATED);
  }
  await local.close();
  const code = crypto.randomUUID();
  const setupHash = Bun.SHA256.hash(code, 'hex');
  const path = join(root, 'initial.zip');
  const db = await createSqliteDatabase({ dataFolder: dataDirectory });
  const agentId = crypto.randomUUID();
  const secret = crypto.randomUUID();
  const now = new Date().toISOString();
  await db`insert into auth_oauthClient(id,clientId,clientSecret,redirectUris) values(${agentId},'local-agent',${secret},'[]')`;
  await db`insert into mcp_client_authorization(id,owner_id,name,oauth_client_id,created_at,updated_at)
    values(${agentId},${OWNER_USER_ID},'Agent','local-agent',${now},${now})`;
  await db`update knowledge_page_revision set author_kind='mcp_client', author_name='Agent',author_mcp_client_authorization_id=${agentId}`;
  await db`insert into auth_session(id,userId,token,expiresAt,createdAt,updatedAt) values(${agentId},${OWNER_USER_ID},${secret},${now},${now},${now})`;
  const [file] = await db`select storage_key from asset`;
  await db.close();
  await Bun.write(join(dataDirectory, 'objects', 'unreferenced'), secret);
  const digest = await createLocalArchive({ dataDirectory, path, setupHash });
  const reader = new ZipReader(new BlobReader(Bun.file(path)), { useWebWorkers: false });
  const remote = join(root, 'cloud');
  for (const entry of await reader.getEntries()) {
    expect(entry.filename === 'app.db' || entry.filename.startsWith('objects/')).toBe(true);
    expect(entry.directory).toBe(false);
    if (!entry.directory) {
      const bytes = await entry.getData(new Uint8ArrayWriter(), { checkSignature: true });
      expect(Buffer.from(bytes).includes(secret)).toBe(false);
      await Bun.write(join(remote, entry.filename), bytes);
    }
  }
  await reader.close();
  const copy = await createSqliteDatabase({ dataFolder: remote, create: false });
  expect(await copy`select * from auth_session`).toHaveLength(0);
  expect(await copy`select * from local_workspace`).toHaveLength(0);
  expect(await copy`select * from mcp_client_authorization where archived_at is null`).toHaveLength(
    0,
  );
  expect(
    await copy`select * from auth_oauthClient where disabled<>1 or clientSecret is not null`,
  ).toHaveLength(0);
  expect(await copy`select id from knowledge_page_revision where author_name='Agent'`).toHaveLength(
    2,
  );
  expect((await copy`select * from resource_change`).length).toBeGreaterThan(0);
  await copy.close();
  const hosted = { dataDirectory: remote, publicUrl: cloudUrl, authPages };
  await expect(createContextUse(hosted)).rejects.toThrow('registration state');
  await expect(createContextUse({ ...hosted, ownerSetupHash: 'wrong' })).rejects.toThrow(
    'registration state',
  );
  await expect(createLocalWorkspace({ ...options, dataDirectory: remote })).rejects.toThrow(
    'registration state',
  );
  const cloud = await createContextUse({ ...hosted, ownerSetupHash: setupHash });
  resources.defer(cloud.close);
  expect(await cloud.ownerRegistration.status()).toEqual({
    ownerRegistered: false,
    setupCodeRequired: true,
  });
  const forbidden = 403;
  await register({ host: cloud, expected: forbidden });
  const cookie = await register({ host: cloud, setupCode: code });
  const get = (path: string) =>
    cloud.app.fetch(new Request(new URL(path, cloudUrl), { headers: { cookie } }));
  expect(await (await get('/api/owner-registration')).json()).toEqual({
    ownerRegistered: true,
    workspaceDigest: digest,
  });
  expect(await cloud.ownerRegistration.status()).toEqual({ ownerRegistered: true });
  expect(await (await get(`/api/assets/${readableId}/content`)).text()).toBe(content);
  expect(await (await get(`/api/assets/${readableId}`)).json()).toMatchObject({ sourceCreatedAt });
  expect((await (await get('/api/pages')).json()).total).toBe(2);
  await cloud.close();
  const restarted = await createContextUse(hosted);
  expect(await restarted.ownerRegistration.status()).toEqual({ ownerRegistered: true });
  await restarted.getSession({ headers: new Headers({ cookie }) });
  await restarted.close();
  const original = await createLocalWorkspace(options);
  expect(original.workspaceId).toBe(local.workspaceId);
  await original.close();
  await Bun.write(join(dataDirectory, 'objects', file.storage_key), 'wrong');
  await expect(createLocalArchive({ dataDirectory, path, setupHash })).rejects.toThrow('integrity');
});
