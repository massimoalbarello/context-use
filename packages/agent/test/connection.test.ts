import { expect, mock, setSystemTime, spyOn, test } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chatGPT, type Vault } from '../chatgpt.ts';
import { openClient } from '../client.ts';
import { authorization, ReconnectRequired } from '../oauth.ts';

const hour = 3_600_000;
const origin = 'http://127.0.0.1:38767';
const account = { provider: 'chatgpt', subject: 'subject', clientId: 'client', label: 'Me' };

test('authorization binds the grant to the selected registration and browser attempt', () => {
  const attempt = authorization({
    hostId: `urn:uuid:${crypto.randomUUID()}`,
    redirect: `${origin}/agent/callback`,
    account,
  });
  const query = new URLSearchParams({ state: 'invalid', code: 'code' });
  expect(attempt.grant(query)).toBeNull();
  query.set('state', attempt.state);
  expect(attempt.grant(query)?.client_id).toBe(account.clientId);
  query.set('client_id', 'other');
  expect(attempt.grant(query)).toBeNull();
  const first = authorization({
    hostId: `urn:uuid:${crypto.randomUUID()}`,
    redirect: `${origin}/agent/callback`,
  });
  query.set('state', first.state);
  query.delete('client_id');
  expect(first.grant(query)).toBeNull();
  query.set('client_id', 'issued');
  expect(first.grant(query)?.client_id).toBe('issued');
});

function savedSession(expires: number) {
  let value: string | null = JSON.stringify({
    ...account,
    access: 'first',
    refresh: 'test',
    expires,
  });
  return {
    get: mock(() => Promise.resolve(value)),
    set(next) {
      value = next;
      return Promise.resolve();
    },
    delete() {
      value = null;
      return Promise.resolve();
    },
  } satisfies Vault;
}

test('turns reuse the access token until renewal and discard it on disconnect', async () => {
  using resources = new DisposableStack();
  const expires = Date.now() + hour;
  const vault = savedSession(expires);
  const provider = chatGPT(vault);
  const model = () => provider.model({ account, signal: new AbortController().signal });
  const catalog = (slug: string) => Response.json({ models: [{ slug, visibility: 'list' }] });
  const transport = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected request'));
  resources.defer(() => transport.mockRestore());
  resources.defer(() => setSystemTime());
  transport.mockResolvedValueOnce(catalog('original'));
  expect(await provider.current()).toEqual(account);
  expect((await model()).model.modelId).toBe('original');
  expect((await model()).model.modelId).toBe('original');
  expect(vault.get).toHaveBeenCalledTimes(1);

  const thirtySeconds = 30_000;
  setSystemTime(expires - thirtySeconds);
  transport.mockResolvedValueOnce(
    Response.json({
      access_token: 'second',
      refresh_token: 'rotated',
      expires_in: 3600,
      scope: 'chatgpt.tokens.use.direct',
    }),
  );
  transport.mockResolvedValueOnce(catalog('renewed'));
  expect((await model()).model.modelId).toBe('renewed');
  expect((await model()).model.modelId).toBe('renewed');
  expect(vault.get).toHaveBeenCalledTimes(2);
  expect(transport).toHaveBeenLastCalledWith(
    expect.stringContaining('/models'),
    expect.objectContaining({ headers: { authorization: 'Bearer second' } }),
  );
  transport.mockResolvedValueOnce(new Response());
  await provider.disconnect();
  expect(String(transport.mock.calls.at(-1)?.[1]?.body)).toContain('token=rotated');
  await expect(model()).rejects.toThrow(ReconnectRequired);
});

test('refresh keeps the subscription through outages and clears only a rejected grant', async () => {
  using resources = new DisposableStack();
  const vault = savedSession(0);
  const provider = chatGPT(vault);
  const model = () => provider.model({ account, signal: new AbortController().signal });
  const transport = spyOn(globalThis, 'fetch');
  resources.defer(() => transport.mockRestore());
  transport.mockResolvedValueOnce(Response.json({ error: 'invalid_grant' }, { status: 503 }));
  await expect(model()).rejects.toThrow('Token exchange failed');
  expect(await provider.current()).toEqual(account);
  transport.mockResolvedValueOnce(
    Response.json({ error: { code: 'refresh_token_expired' } }, { status: 401 }),
  );
  await expect(model()).rejects.toThrow(ReconnectRequired);
  expect(await vault.get()).toBeNull();
});

test('each Mac keeps its own sign-in identity and registrations across restarts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cu-mac-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dir, { recursive: true }));
  const second = await mkdtemp(join(tmpdir(), 'cu-mac-'));
  resources.defer(() => rm(second, { recursive: true }));
  const workspaceId = crypto.randomUUID();
  const client = await openClient({ directory: dir, workspaceId });
  const otherUsers = 0o077;
  expect((await stat(join(dir, 'client.db'))).mode & otherUsers).toBe(0);
  client.save(account);
  client.conversation.append({
    provider: account.provider,
    account: account.subject,
    message: { role: 'user', text: 'My notes', addresses: [] },
  });
  client.close();
  const reopened = await openClient({ directory: dir, workspaceId });
  resources.defer(reopened.close);
  expect(reopened.keychainId).toBe(client.keychainId);
  expect(reopened.hostId).not.toBe(workspaceId);
  expect(reopened.hostId).toBe(client.hostId);
  expect(reopened.accounts(account.provider)).toEqual([account]);
  expect(reopened.conversation.history().messages.map((m) => m.text)).toEqual(['My notes']);
  const other = await openClient({ directory: second, workspaceId });
  resources.defer(other.close);
  expect(other.hostId).not.toBe(client.hostId);
  expect(other.accounts(account.provider)).toEqual([]);
  expect(other.conversation.history().messages).toEqual([]);
});

test('model discovery belongs to the current session and retries after a failure', async () => {
  using resources = new DisposableStack();
  const transport = spyOn(globalThis, 'fetch');
  resources.defer(() => transport.mockRestore());
  const expires = Date.now() + hour;
  let session = { ...account, access: 'test', refresh: 'refresh', expires };
  const provider = chatGPT({
    get: () => Promise.resolve(JSON.stringify(session)),
    set: () => Promise.reject(),
    delete: () => Promise.reject(),
  });
  const model = () => provider.model({ account: session, signal: new AbortController().signal });
  transport.mockResolvedValueOnce(new Response(null, { status: 503 }));
  for (const slug of ['model-2', 'model-3', 'model-4']) {
    transport.mockResolvedValueOnce(Response.json({ models: [{ slug, visibility: 'list' }] }));
  }
  await expect(model()).rejects.toThrow('Model discovery failed');
  expect((await model()).model.modelId).toBe('model-2');
  expect((await model()).model.modelId).toBe('model-2');
  session = { ...session, subject: 'another' };
  expect((await model()).model.modelId).toBe('model-3');
  provider.invalidateAccess();
  expect((await model()).model.modelId).toBe('model-4');
});
