import { expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalWorkspace } from '@context-use/context-use';
import { chatGPT, chatGPTIdentity, chatGPTModel } from '../chatgpt.ts';
import { openClient } from '../client.ts';
import { conversationContext } from '../context.ts';
import type { ChatMessage } from '../protocol.ts';
import { runAgent } from '../run.ts';
import { agentSession } from '../session.ts';

import { stream } from './stream.ts';

const origin = 'http://127.0.0.1:38767';
const account = { provider: 'chatgpt', subject: 'subject', clientId: 'client', label: 'Me' };

test('rolling summaries preserve raw history and keep recent messages and addresses verbatim', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-agent-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const client = await openClient({ directory, workspaceId: crypto.randomUUID() });
  resources.defer(client.close);
  const store = client.conversation;
  const prompts: string[] = [];
  const transport = (...[, options]: Parameters<typeof fetch>) => {
    prompts.push(String(options?.body));
    return Promise.resolve(stream({ type: 'message', id: 'msg' }));
  };
  const next = { ...account, provider: 'second', subject: 'other' };

  const count = 105;
  for (let i = 0; i < count; i++) {
    const owner = i % 2 ? next : account;
    store.append({
      account: owner.subject,
      provider: owner.provider,
      message: {
        role: i % 2 ? 'assistant' : 'user',
        text: `Message #${i}.`,
        addresses: i % 2 ? ['context-use://page/a-test'] : [],
      },
    });
  }
  const input = {
    store,
    signal: new AbortController().signal,
    activity: () => {},
    intelligence: chatGPTModel({
      access: 'test',
      slug: 'test',
      transport: transport as typeof fetch,
    }),
  };
  const context = await conversationContext(input);
  expect(prompts[0]).toContain('Message #0.');
  expect(prompts.at(-1)).toContain('Done');
  expect(prompts.at(-1)).not.toContain('Message #0.');
  expect(context[0]?.content).toContain('Done');
  expect(context.at(-2)?.content).toBe('Message #103.\ncontext-use://page/a-test');
  expect(context.at(-1)?.content).toBe('Message #104.');
  expect(context.length).toBeLessThan(count);
  const calls = prompts.length;
  expect(await conversationContext(input)).toEqual(context);
  expect(prompts.length).toBe(calls);
  expect(store.context(1).summary?.text).toBe('Done');
  const latest = store.history();
  expect(latest.before).toBeDefined();
  const first = store.history(latest.before);
  expect(first.messages[0]?.text).toBe('Message #0.');
  expect(first.messages.length + latest.messages.length).toBe(count);
  const unrelated = await openClient({ directory, workspaceId: 'https://example.test' });
  resources.defer(unrelated.close);
  expect(unrelated.conversation.context(count)).toEqual({ summary: null, messages: [] });
  expect(() =>
    unrelated.conversation.summarize({ through: first.messages[0]!.id, text: 'invalid' }),
  ).toThrow();
});

async function localWorkspace(resources: AsyncDisposableStack) {
  const directory = await mkdtemp(join(tmpdir(), 'cu-agent-'));
  resources.defer(() => rm(directory, { recursive: true }));
  const workspace = await createLocalWorkspace({
    dataDirectory: directory,
    publicUrl: new URL(origin),
    authPages: { login: '/app/login', consent: '/app/mcp/authorize' },
  });
  resources.defer(workspace.close);
  return workspace;
}

test('shared tools save, archive and read files directly, asking only for the local upload', async () => {
  await using resources = new AsyncDisposableStack();
  const workspace = await localWorkspace(resources);
  const tools = workspace.toolsForAgent(chatGPTIdentity.name);
  async function invoke({ name, input }: { name: string; input: unknown }) {
    const result = await tools.get(name)?.execute(input);
    return result?.structuredContent as Record<string, unknown>;
  }
  const guide = await invoke({ name: 'read_hypermedia_curation_guide', input: {} });
  const address = 'context-use://page/a-test';
  const obsolete = await invoke({
    name: 'create_knowledge_page',
    input: {
      guide_version: guide.guide_version,
      markdown: '# Obsolete\n\nOld notes.',
      changeMessage: 'Draft',
    },
  });
  const image =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP438AAAAQBAYDFKhhdAAAAAElFTkSuQmCC';
  const asset = 'context-use://asset/my-file';
  const calls = [
    ['read_hypermedia_curation_guide', {}],
    [
      'create_knowledge_page',
      {
        guide_version: guide.guide_version,
        markdown: '# A test\n\nOriginal text.',
        changeMessage: 'Draft',
      },
    ],
    [
      'update_knowledge_page',
      {
        address,
        guide_version: guide.guide_version,
        edits: [{ oldText: 'Original text.', newText: 'Revised text.' }],
        changeMessage: 'Revise',
      },
    ],
    [
      'archive_knowledge_page',
      { address: obsolete.address, guide_version: guide.guide_version, changeMessage: 'Remove' },
    ],
    ['create_asset_upload', { name: 'My file', changeMessage: 'Upload' }],
    ['read_asset', { address: asset, includeDownload: true }],
  ] as const;
  let index = 0;
  const transport = (...[, init]: Parameters<typeof fetch>) => {
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ store: false, stream: true });
    expect(body.tools[0].type).toBe('namespace');
    expect(body.tools[0].tools.map((tool: { name: string }) => tool.name)).toEqual([
      ...tools.keys(),
    ]);
    expect(JSON.stringify(body.input)).not.toContain('x-context-use-transfer-capability');
    const call = calls[index++];
    if (!call) {
      expect(JSON.stringify(body.input)).toContain(image);
      return Promise.resolve(stream({ type: 'message', id: 'msg' }));
    }
    return Promise.resolve(
      stream({
        type: 'function_call',
        name: call[0],
        arguments: JSON.stringify(call[1]),
        namespace: 'context_use',
        id: `id${index}`,
        call_id: `call${index}`,
        status: 'completed',
      }),
    );
  };
  const reply: ChatMessage = { role: 'assistant', text: '', addresses: [] };
  const uploads: string[] = [];
  await runAgent({
    workspace: { tools, agent: workspace.agent },
    signal: new AbortController().signal,
    intelligence: chatGPTModel({
      access: 'test',
      slug: 'gpt-5',
      transport: transport as typeof fetch,
    }),
    messages: [
      { role: 'user', content: 'Make a page, archive Obsolete and read my uploaded image.' },
    ],
    publish: () => {},
    reply,
    activity: () => {},
    chooseFile: ({ name }) => {
      uploads.push(name);
      return Promise.resolve(
        new File([Buffer.from(image, 'base64')], 'test.png', { type: 'image/png' }),
      );
    },
  });
  expect(uploads).toEqual(['My file']);
  expect(reply.addresses).toEqual([address, 'context-use://page/obsolete', asset]);
  const archived = await invoke({
    name: 'read_knowledge_page',
    input: { address: obsolete.address },
  });
  expect(archived.error).toMatchObject({ code: 'not_found' });
  expect(reply.text).toBe('Done');
  const page = await invoke({ name: 'read_knowledge_page', input: { address } });
  expect(page.markdown).toContain('Revised text.');
  expect(page.revisions).toContainEqual(
    expect.objectContaining({ author: { kind: 'owner', name: 'ChatGPT · Context Use Agent' } }),
  );
});

test('disconnect follows Keychain deletion even when ChatGPT is offline', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cu-agent-'));
  await using resources = new AsyncDisposableStack();
  resources.defer(() => rm(directory, { recursive: true }));
  const client = await openClient({ directory, workspaceId: crypto.randomUUID() });
  resources.defer(client.close);
  const transport = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  resources.defer(() => transport.mockRestore());
  let locked = true;
  let stored: string | null = JSON.stringify({
    ...account,
    access: 'test',
    refresh: 'test',
    expires: 0,
  });
  const provider = chatGPT({
    get: () => Promise.resolve(stored),
    set: () => Promise.reject(),
    delete() {
      if (locked) {
        return Promise.reject(new Error('locked'));
      }
      stored = null;
      return Promise.resolve();
    },
  });
  const session = await agentSession({
    client,
    provider,
    origin,
    open: () => {},
    finish: () => {},
  });
  const { connectionId } = session;
  await session.disconnect();
  expect(session.account).toEqual(account);
  expect(session.connectionId).toBe(connectionId);
  expect(session.error).toContain('Keychain');
  expect(transport).not.toHaveBeenCalled();
  locked = false;
  await session.disconnect();
  expect(await provider.current()).toBeUndefined();
  expect(session.account).toBeUndefined();
  expect(session.connectionId).not.toBe(connectionId);
  expect(session.error).toContain('ChatGPT settings');
});

test('stopping while the upload request is prepared prevents sending file contents', async () => {
  await using resources = new AsyncDisposableStack();
  const workspace = await localWorkspace(resources);
  const name = 'create_asset_upload';
  const tools = new Map(workspace.toolsForAgent(chatGPTIdentity.name));
  const upload = tools.get(name)!;
  const abort = new AbortController();
  tools.set(name, {
    ...upload,
    async execute(input) {
      const result = await upload.execute(input);
      if (!result.isError) {
        abort.abort();
      }
      return result;
    },
  });
  const transport = spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    stream({
      type: 'function_call',
      name,
      arguments: JSON.stringify({ name: 'Note', changeMessage: 'Upload' }),
      namespace: 'context_use',
      id: 'id',
      call_id: 'call',
      status: 'completed',
    }),
  );
  resources.defer(() => transport.mockRestore());
  const transfer = spyOn(workspace, 'agent');
  resources.defer(() => transfer.mockRestore());
  await runAgent({
    workspace: { tools, agent: workspace.agent },
    signal: abort.signal,
    intelligence: chatGPTModel({
      access: 'test',
      slug: 'test',
    }),
    messages: [{ role: 'user', content: 'Upload this file.' }],
    publish: () => {},
    reply: { role: 'assistant', text: '', addresses: [] },
    activity: () => {},
    chooseFile: () => Promise.resolve(new File(['private'], 'note.txt')),
  });
  expect(abort.signal.aborted).toBe(true);
  expect(transfer).not.toHaveBeenCalled();
});
