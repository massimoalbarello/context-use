import { expect, spyOn, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ContextUse, createContextUse, createLocalWorkspace } from '@context-use/context-use';
import { chatGPT, chatGPTIdentity, chatGPTModel } from '@repo/agent/chatgpt';
import { openClient } from '@repo/agent/client';
import { type AgentHost, createAgent, desktopAgent } from '@repo/agent/controller';
import type { AgentState } from '@repo/agent/protocol';
import { stream } from '../../../packages/agent/test/stream.ts';
import {
  cloudUrl,
  cookies,
  register,
} from '../../../packages/context-use/test/support/hosted-owner.ts';
import { authPages } from '../../../packages/context-use/test/support/locations.ts';
import { testPasskey } from '../../../packages/context-use/test/support/test-passkey.ts';
import { linkedWorkspace } from '../linked-agent.ts';

const FORBIDDEN = 403;
const origin = 'http://127.0.0.1:38767';
const account = { provider: 'chatgpt', subject: 'subject', clientId: 'client', label: 'Me' };

test('only the desktop can start sign-in and callbacks expire when stopped', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-agent-host-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const workspace = await createLocalWorkspace({
    dataDirectory: join(directory, 'workspace'),
    publicUrl: new URL(origin),
    authPages: { login: '/app/login', consent: '/app/mcp/authorize' },
  });
  resources.defer(workspace.close);
  const credentials = spyOn(Bun.secrets, 'get').mockResolvedValue(null);
  resources.defer(() => credentials.mockRestore());
  const opened: URL[] = [];
  const agent = desktopAgent({
    directory,
    workspace,
    origin,
    open: (url) => opened.push(new URL(url)),
  });
  resources.defer(agent.close);
  function post({
    local,
    action,
    source = origin,
  }: {
    local: boolean;
    action: string;
    source?: string;
  }) {
    const body = new FormData();
    body.set('command', JSON.stringify({ action }));
    return agent.fetch({
      local,
      request: new Request(`${origin}/api/agent`, {
        method: 'POST',
        headers: { origin: source, 'x-context-agent': '1' },
        body,
      }),
    });
  }
  expect((await post({ local: false, action: 'connect' }))?.status).toBe(FORBIDDEN);
  expect(
    (await post({ local: true, source: 'https://example.com', action: 'connect' }))?.status,
  ).toBe(FORBIDDEN);
  expect(opened).toHaveLength(0);
  expect(credentials).not.toHaveBeenCalled();
  expect((await post({ local: true, action: 'connect' }))?.ok).toBe(true);
  const auth = opened[0]!;
  expect(auth.origin).toBe('https://auth.openai.com');
  const client = await openClient({ directory, workspaceId: workspace.workspaceId });
  resources.defer(client.close);
  expect(auth.searchParams.get('ext_agent_host_id')).toBe(`urn:uuid:${client.hostId}`);
  expect(client.hostId).not.toBe(workspace.workspaceId);
  const callback = new URL(auth.searchParams.get('redirect_uri')!);
  callback.searchParams.set('state', auth.searchParams.get('state')!);
  await post({ local: true, action: 'stop' });
  const response = await agent.fetch({ local: false, request: new Request(callback) });
  expect(await response?.text()).toContain('expired');
});

test('Agent can retry database and Keychain failures without blocking the workspace', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-broken-client-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const workspace = await createLocalWorkspace({
    dataDirectory: join(directory, 'workspace'),
    publicUrl: new URL(origin),
    authPages,
  });
  resources.defer(workspace.close);
  const credentials = spyOn(Bun.secrets, 'get').mockResolvedValue(null);
  resources.defer(() => credentials.mockRestore());
  const file = join(directory, 'client.db');
  await Bun.write(file, 'invalid SQLite');
  const agent = desktopAgent({ directory, workspace, origin, open: () => {} });
  resources.defer(agent.close);
  const request = () => agent.fetch({ local: true, request: dashboard() });
  const unavailable = 503;
  expect((await request())?.status).toBe(unavailable);
  expect(await Bun.file(file).text()).toBe('invalid SQLite');
  expect(await workspace.isEmpty()).toBe(true);
  await rm(file);
  credentials.mockRejectedValueOnce(new Error('Keychain unavailable'));
  expect((await request())?.status).toBe(unavailable);
  expect((await request())?.ok).toBe(true);
});

const unauthorized = 401;
const conflict = 409;
function dashboard(command?: object) {
  const body = new FormData();
  if (command) {
    body.set('command', JSON.stringify(command));
  }
  return new Request(new URL('/api/agent', origin), {
    headers: { origin, 'x-context-agent': '1' },
    ...(command ? { method: 'POST', body } : {}),
  });
}

async function pairDesktop({
  host,
  browser,
  device,
}: {
  host: ContextUse;
  browser: string;
  device: ReturnType<typeof testPasskey>;
}) {
  const size = 32;
  const verifier = randomBytes(size).toString('base64url');
  const state = randomBytes(size).toString('base64url');
  const query = new URLSearchParams({
    client_id: 'electron',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const headers = { 'content-type': 'application/json', origin: cloudUrl.origin };
  async function post({ path, body }: { path: string; body: object }) {
    const response = await host.app.fetch(
      new Request(new URL(`/api/auth/${path}`, cloudUrl), {
        method: 'POST',
        headers: { ...headers, cookie: browser },
        body: JSON.stringify(body),
      }),
    );
    expect(response.ok).toBe(true);
    return response.json();
  }
  const { options, token: recentGrant } = await post({
    path: 'clients/begin-change',
    body: { action: 'connect', state, challenge: query.get('code_challenge') },
  });
  const grant =
    recentGrant ??
    (
      await post({
        path: 'passkey/approve-change',
        body: {
          challenge: options.challenge,
          assertion: device.authentication({
            origin: cloudUrl.origin,
            challenge: options.challenge,
          }),
        },
      })
    ).token;
  const approval = await host.app.fetch(
    new Request(new URL(`/api/auth/electron/transfer-user?${query}`, cloudUrl), {
      method: 'POST',
      headers: { ...headers, cookie: browser, 'x-passkey-approval': grant },
      body: '{}',
    }),
  );
  expect(approval.ok).toBe(true);
  const { electron_authorization_code: token } = await approval.json();
  const exchange = await host.app.fetch(
    new Request(new URL('/api/auth/electron/token', cloudUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify({ token, state, code_verifier: verifier }),
    }),
  );
  expect(exchange.ok).toBe(true);
  return cookies(exchange);
}

function cloudModel({
  workspace,
  start,
  finish,
  prompts,
}: {
  prompts: string[];
  workspace: AgentHost;
  start: Promise<void>;
  finish: Promise<void>;
}) {
  let created = false;
  const transport = async (...[, options]: Parameters<typeof fetch>) => {
    if (String(options?.body).includes('Second private prompt')) {
      expect(String(options?.body)).not.toContain('Remember the original outline');
      return stream({ type: 'message', id: 'msg-second' });
    }
    prompts.push(String(options?.body));
    await start;
    if (created) {
      await finish;
      return stream({ type: 'message', id: 'msg', reasoningTokens: 7 });
    }
    created = true;
    const guide = await (await workspace.toolsForAgent(chatGPTIdentity.name))
      .get('read_hypermedia_curation_guide')!
      .execute({});
    return stream({
      type: 'function_call',
      reasoningTokens: 12,
      name: 'create_knowledge_page',
      arguments: JSON.stringify({
        guide_version: (guide.structuredContent as Record<string, unknown>).guide_version,
        markdown: '# Hosted note\n\nSaved in the cloud.',
        changeMessage: 'Draft',
      }),
      namespace: 'context_use',
      id: 'id1',
      call_id: 'call1',
      status: 'completed',
    });
  };
  return chatGPTModel({
    access: 'test',
    slug: 'test',
    transport: transport as unknown as typeof fetch,
  });
}

test('paired Macs run independently with private conversations and shared authenticated MCP tools', async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'cu-linked-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(dataDirectory, { recursive: true }));
  const host = await createContextUse({ dataDirectory, publicUrl: cloudUrl, authPages });
  resources.defer(host.close);
  const device = testPasskey(cloudUrl.hostname);
  const browser = await register({ host, device });
  const cookie = await pairDesktop({ host, browser, device });
  const access = crypto.randomUUID();
  let discoveries = 0;
  let offline = false;
  const request = async (input: Request) => {
    expect(input.redirect).toBe('error');
    expect(input.headers.get('authorization')).toBeNull();
    expect(new URL(input.url).pathname).toBe('/api/agent/mcp');
    const body = await input.clone().text();
    if (body.includes('tools/list')) {
      discoveries++;
    }
    if (offline) {
      throw new Error('offline');
    }
    expect(body).not.toContain(access);
    expect(body).not.toContain('Remember the original outline');
    expect(body).not.toContain('Second private prompt');
    return host.app.fetch(input);
  };
  const url = new URL('/api/agent/mcp', cloudUrl);
  const post = (headers: Record<string, string>) =>
    host.app.fetch(
      new Request(url, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: '{}',
      }),
    );
  expect((await post({ origin: cloudUrl.origin })).status).toBe(unauthorized);
  expect((await post({ origin: 'https://example.com', cookie })).status).toBe(FORBIDDEN);
  const workspace = linkedWorkspace({ origin: cloudUrl.origin, cookie, request });
  const start = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const prompts: string[] = [];
  async function mac({ workspace, label }: { workspace: AgentHost; label: string }) {
    const directory = await mkdtemp(join(tmpdir(), 'cu-device-'));
    resources.defer(() => rm(directory, { recursive: true }));
    const client = await openClient({ directory, workspaceId: workspace.workspaceId });
    const session = {
      ...account,
      subject: label,
      label,
      access: access + label,
      refresh: 'test',
      expires: Date.now(),
    };
    client.save({ ...account, subject: label, label });
    const provider = {
      ...chatGPT({
        get: () => Promise.resolve(JSON.stringify(session)),
        set: () => Promise.reject(),
        delete: () => Promise.reject(),
      }),
      model: () =>
        Promise.resolve(
          cloudModel({ workspace, start: start.promise, finish: finish.promise, prompts }),
        ),
    };
    const agent = createAgent({
      workspace,
      connect: () => Promise.resolve({ client, provider }),
      origin,
      open: () => {},
    });
    resources.defer(agent.close);
    async function fetch(request: Request) {
      const response = await agent.fetch({ local: true, request });
      if (!response) {
        throw new Error('Missing agent route');
      }
      return response;
    }
    return {
      client,
      fetch,
      read: async (): Promise<AgentState> => (await fetch(dashboard())).json(),
    };
  }
  const first = await mac({ workspace, label: 'First Mac' });
  const store = first.client.conversation;
  for (const role of ['user', 'assistant'] as const) {
    store.append({
      account: 'older-account',
      provider: 'other',
      message: {
        role,
        text: role === 'user' ? 'Remember the original outline' : 'Outline saved',
        addresses: [],
      },
    });
  }
  const read = first.read;
  const send = (command: object) => first.fetch(dashboard(command));
  const { connectionId, messages } = await read();
  expect(messages.map((m) => m.text)).toEqual(['Remember the original outline', 'Outline saved']);
  expect((await send({ action: 'disconnect', connectionId: crypto.randomUUID() })).status).toBe(
    conflict,
  );
  expect(
    (await send({ action: 'send', connectionId: crypto.randomUUID(), text: 'stale' })).status,
  ).toBe(conflict);
  expect((await send({ action: 'send', connectionId, text: 'Draft a note' })).ok).toBe(true);
  const secondMac = await pairDesktop({ host, browser, device });
  expect(secondMac).not.toBe(cookie);
  const remote = linkedWorkspace({ origin: cloudUrl.origin, cookie: secondMac, request });
  const second = await mac({ workspace: remote, label: 'Second Mac' });
  const state = await second.read();
  expect(state.messages).toEqual([]);
  expect(second.client.hostId).not.toBe(first.client.hostId);
  expect(
    (
      await second.fetch(
        dashboard({
          action: 'send',
          connectionId: state.connectionId,
          text: 'Second private prompt',
        }),
      )
    ).ok,
  ).toBe(true);
  const subscribe = dashboard();
  subscribe.headers.set('accept', 'text/event-stream');
  const response = await first.fetch(subscribe);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let events = '';
  const otherStream = await second.fetch(subscribe.clone());
  start.resolve();
  await otherStream.text();
  expect((await second.read()).messages.map((m) => m.text)).toEqual([
    'Second private prompt',
    'Done',
  ]);
  expect((await read()).status).toBeDefined();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }
    events += value;
    if (events.includes('context-use://page/hosted-note')) {
      finish.resolve();
    }
  }
  expect(events).toContain('"title":"Create knowledge page"');
  expect(events).toContain('"reasoningTokens":12');
  expect(events).not.toContain('Saved in the cloud.');
  expect(events).toContain('"type":"resource"');
  expect(events).toContain('"type":"delta","text":"Done"');
  expect(events.indexOf('"type":"resource"')).toBeLessThan(events.indexOf('"type":"delta"'));
  const result = await read();
  expect(result.error).toBeUndefined();
  expect(result.activity).toEqual({
    tools: [{ id: 'call1', title: 'Create knowledge page' }],
    callingTool: false,
    reasoningTokens: 19,
  });
  expect((await second.read()).activity?.tools).toEqual([]);
  expect(prompts[0]).toContain('Remember the original outline');
  expect(prompts[0]).toContain('Outline saved');
  expect(prompts[0]).not.toContain('older-account');
  expect(result.messages.at(-1)?.addresses).toEqual(['context-use://page/hosted-note']);
  const page = await (await remote.toolsForAgent(chatGPTIdentity.name))
    .get('read_knowledge_page')!
    .execute({ address: 'context-use://page/hosted-note' });
  expect(page.structuredContent).toMatchObject({
    markdown: expect.stringContaining('Saved in the cloud.'),
  });
  expect(result.account).toBe('First Mac');
  expect(state.account).toBe('Second Mac');
  expect(state.connectionId).not.toBe(result.connectionId);
  expect(result.messages.map((m) => m.text)).not.toContain('Second private prompt');
  expect(await Bun.file(join(dataDirectory, 'client.db')).exists()).toBe(false);
  expect(await Bun.file(join(dataDirectory, 'app.db')).text()).not.toContain(access);
  const previous = discoveries;
  const cached = await remote.toolsForAgent(chatGPTIdentity.name);
  expect(discoveries).toBe(previous);
  offline = true;
  await expect(cached.get('read_hypermedia_curation_guide')!.execute({})).rejects.toThrow();
  offline = false;
  await remote.toolsForAgent(chatGPTIdentity.name);
  expect(discoveries).toBeGreaterThan(previous);
  const next = await remote.toolsForAgent('Test Provider');
  const guide = await next.get('read_hypermedia_curation_guide')!.execute({});
  await next.get('create_knowledge_page')!.execute({
    guide_version: (guide.structuredContent as Record<string, unknown>).guide_version,
    markdown: '# Second note\n\nShared on the same instance.',
    changeMessage: 'Save',
  });
  const history = await host.app.fetch(
    new Request(new URL('/api/history', cloudUrl), { headers: { cookie: secondMac } }),
  );
  const { items } = await history.json();
  expect(items).toContainEqual(
    expect.objectContaining({
      readableId: 'second-note',
      clientName: 'Test Provider · Context Use Agent',
    }),
  );
  expect(items).toContainEqual(
    expect.objectContaining({
      action: 'created',
      readableId: 'hosted-note',
      clientName: 'ChatGPT · Context Use Agent',
    }),
  );

  expect(JSON.stringify(state)).not.toContain(access);
});

test('linked asset transfers honor Stop without forwarding the workspace session', async () => {
  const abort = new AbortController();
  const workspace = linkedWorkspace({
    origin: cloudUrl.origin,
    cookie: 'private',
    request(input) {
      expect(input.headers.has('cookie')).toBe(false);
      expect(input.signal.aborted).toBe(false);
      abort.abort();
      expect(input.signal.aborted).toBe(true);
      return Promise.resolve(new Response());
    },
  });
  await workspace.agent(
    new Request(new URL('/mcp/asset-transfers/test', cloudUrl), { signal: abort.signal }),
  );
});
