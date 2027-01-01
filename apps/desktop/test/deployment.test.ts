import { expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalWorkspace } from '@context-use/context-use';
import { openClient } from '@repo/agent/client';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { cloudOrigin, loadConnection } from '../connection.mjs';
import { deployWorkspace } from '../deployment.ts';
import { linkedWorkspace } from '../linked-agent.ts';
import { finishPairing } from '../pairing.ts';

const origin = 'https://instance.nibrun.app';
const cookie = 'test-session';
const token = 'device-access-token';
const signed = 'https://objects.example.org/initial.zip?signature=test';

function nibrunFixture(privateData: string[]) {
  const release = { id: 'deployment', artifactId: 'binary', state: 'running' };
  let account = 'owner';
  let name = '';
  let created = 0;
  let started = 0;
  let uploads = 0;
  let confirmed = false;
  let setupHash = '';
  const app = () => ({
    id: 'target',
    ownerId: 'owner',
    name,
    hostnames: [{ kind: 'platform', hostname: new URL(origin).hostname }],
  });
  async function upload(request: Request) {
    expect(request.headers.has('authorization')).toBe(false);
    const length = Number(request.headers.get('content-length'));
    const bytes = new Uint8Array(await request.arrayBuffer());
    expect(bytes.byteLength).toBe(length);
    const zip = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false });
    const entries = await zip.getEntries();
    expect(entries.map((entry) => entry.filename)).toEqual(['app.db']);
    const entry = entries[0]!;
    if (entry.directory) {
      throw new Error('Missing workspace database');
    }
    const db = Buffer.from(await entry.getData(new Uint8ArrayWriter(), { checkSignature: true }));
    await zip.close();
    for (const value of privateData) {
      expect(db.includes(value)).toBe(false);
    }
    if (++uploads === 1) {
      throw new Error('Offline');
    }
    return new Response();
  }
  async function request(req: Request): Promise<Response> {
    if (req.url === signed) {
      return upload(req);
    }
    expect(req.headers.get('authorization')).toBe(`Bearer ${token}`);
    expect(new URL(req.url).origin).toBe('https://app.nibrun.com');
    const path = new URL(req.url).pathname;
    switch (`${req.method} ${path}`) {
      case 'GET /api/auth/get-session':
        return Response.json({ user: { id: account } });
      case 'GET /api/apps':
        return Response.json({ apps: created ? [app()] : [] });
      case 'POST /api/apps': {
        const payload = await req.json();
        name = payload.name;
        setupHash = payload.config.environment.CONTEXT_USE_SETUP_HASH;
        created++;
        throw new Error('App response lost');
      }
      case 'POST /api/apps/target/artifacts':
        expect((await req.json()).url).toMatch(/releases\/download\/nibrun-latest\/context-use$/);
        return Response.json({ id: 'binary', digest: 'hash' });
      case 'POST /api/apps/target/imports':
        return Response.json({ importId: 'archive', url: signed });
      case 'PATCH /api/apps/target/imports/archive':
        confirmed = (await req.json()).upload === 'complete';
        return Response.json({});
      case 'GET /api/apps/target/deployments':
        return Response.json({ deployments: started ? [release] : [] });
      case 'POST /api/apps/target/deployments':
        expect(confirmed).toBe(true);
        expect(await req.json()).toEqual({ artifactId: 'binary', initialDataFrom: 'archive' });
        started++;
        throw new Error('Deployment response lost');
      case 'GET /api/apps/target/deployments/deployment':
        return Response.json(release);
      default:
        throw new Error(`Unexpected request ${path}`);
    }
  }
  return {
    request,
    login: (id: string) => {
      account = id;
    },
    stats: () => ({ created, started, uploads, setupHash }),
  };
}

test('retries the ZIP from byte zero and recovers the same app and deployment after lost responses', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-deploy-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const dataDirectory = join(directory, 'workspace');
  const local = await createLocalWorkspace({
    dataDirectory,
    publicUrl: new URL('http://127.0.0.1:38767'),
    authPages: { login: '/app/login', consent: '/app/mcp/authorize' },
  });
  const localWorkspaceId = local.workspaceId;
  const client = await openClient({ directory, workspaceId: localWorkspaceId });
  const prompt = 'This stays private';
  const summary = 'Private summary';
  client.conversation.append({
    provider: 'chatgpt',
    account: 'private-account',
    message: { role: 'user', text: prompt, addresses: [] },
  });
  client.conversation.summarize({
    through: client.conversation.history().messages[0]!.id,
    text: summary,
  });
  client.close();
  expect(await local.isEmpty()).toBe(true);
  await local.close();
  const remote = nibrunFixture([prompt, summary, 'private-account', client.hostId]);
  let initial = true;
  const deploy = () =>
    deployWorkspace({
      directory,
      dataDirectory,
      token,
      localWorkspaceId: initial ? localWorkspaceId : undefined,
      signal: new AbortController().signal,
      request: remote.request,
    });
  await expect(deploy()).rejects.toThrow('App response lost');
  initial = false;
  remote.login('other');
  await expect(deploy()).rejects.toThrow('account you used to start this deployment');
  remote.login('owner');
  await expect(deploy()).rejects.toThrow('Offline');
  await expect(deploy()).rejects.toThrow('Deployment response lost');
  await deploy();
  const pending = await loadConnection(directory);
  if (pending?.state !== 'pairing') {
    throw new Error('Expected to resume at pairing');
  }
  expect(remote.stats()).toEqual({
    created: 1,
    started: 1,
    uploads: 2,
    setupHash: Bun.SHA256.hash(pending.setupCode, 'hex'),
  });
  expect(await Bun.file(join(directory, 'initial.zip')).exists()).toBe(false);
  const pair = (workspaceDigest: string) =>
    finishPairing({
      directory,
      origin,
      cookie,
      empty: false,
      request: (req) => {
        expect(req.headers.get('cookie')).toBe(cookie);
        return Promise.resolve(Response.json({ ownerRegistered: true, workspaceDigest }));
      },
    });
  await expect(pair('different')).rejects.toThrow('does not match');
  expect(await loadConnection(directory)).toEqual(pending);
  await pair(pending.digest);
  const linked = await loadConnection(directory);
  if (linked?.state !== 'connected') {
    throw new Error('Expected to be connected');
  }
  const workspace = linkedWorkspace({ ...linked, cookie });
  const reopened = await openClient({ directory, workspaceId: workspace.workspaceId });
  resources.defer(reopened.close);
  expect(reopened.keychainId).toBe(client.keychainId);
  expect(reopened.conversation.history().messages[0]?.text).toBe(prompt);
  expect(reopened.conversation.context(1).summary?.text).toBe(summary);
  const other = linkedWorkspace({ origin, cookie });
  const unrelated = await openClient({ directory, workspaceId: other.workspaceId });
  resources.defer(unrelated.close);
  expect(unrelated.conversation.history().messages).toEqual([]);
});

test('a disconnected client can only reauthorize its saved cloud instance', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-reconnect-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const saved = { state: 'connected', origin } as const;
  await writeFile(join(directory, 'connection.json'), JSON.stringify(saved));
  const requests: string[] = [];
  let ownerRegistered = false;
  const reconnect = (target: string) =>
    finishPairing({
      directory,
      origin: target,
      cookie,
      empty: false,
      request: (request) => {
        requests.push(request.url);
        return Promise.resolve(Response.json({ ownerRegistered }));
      },
    });
  await expect(reconnect('https://another.example.org')).rejects.toThrow('original cloud instance');
  expect(requests).toEqual([]);
  await expect(reconnect(origin)).rejects.toThrow('does not match');
  expect(requests).toEqual([`${origin}/api/owner-registration`]);
  expect(await loadConnection(directory)).toEqual(saved);
  ownerRegistered = true;
  await reconnect(origin);
  expect(await loadConnection(directory)).toEqual(saved);
});

test('direct pairing checks emptiness again and fails closed on damaged state', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-pair-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const pair = (empty: boolean) =>
    finishPairing({
      directory,
      origin,
      cookie,
      empty,
      request: () => Promise.resolve(Response.json({ ownerRegistered: true })),
    });
  await expect(pair(false)).rejects.toThrow('empty workspace');
  expect(await loadConnection(directory)).toBeNull();
  await pair(true);
  expect(await loadConnection(directory)).toEqual({ state: 'connected', origin });
  await writeFile(join(directory, 'connection.json'), JSON.stringify({ state: 'pairing', origin }));
  await expect(loadConnection(directory)).rejects.toThrow('Invalid connection state');
  for (const url of [
    'http://example.org',
    'https://user@example.org',
    `${origin}/app`,
    `${origin}?code=x`,
  ]) {
    expect(() => cloudOrigin(url)).toThrow();
  }
});
