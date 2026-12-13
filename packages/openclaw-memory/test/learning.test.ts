/** biome-ignore-all lint/complexity/useMaxParams: Host hook callbacks use positional arguments. */
import { afterEach, expect, test } from 'bun:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  OpenClawPluginApi,
  OpenClawPluginService,
  PluginRuntime,
} from 'openclaw/plugin-sdk/core';
import { isSubagentSessionKey } from 'openclaw/plugin-sdk/routing';
import { callMemoryTool } from '../src/client';
import { FINISH_LEARNING_TOOL, SAVE_ATTACHMENT_TOOL } from '../src/contract';
import { registerLearning } from '../src/learning';
import { LearningStore } from '../src/learning-store';
import { removalFile } from '../src/removal';
import { writeState } from '../src/state';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});
const CONNECTION_ID = '00000000-0000-4000-8000-000000000001';
const config = { agentId: 'main', serverUrl: 'https://memory.example/mcp' };
const context = {
  agentId: 'main',
  sessionKey: 'agent:main:telegram:group:123:topic:1',
  sessionId: 'session-1',
};
const messages = [
  { role: 'user', content: 'Mira has an exhibition tonight. I will visit the museum.' },
];

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'learning-hooks-'));
  const directory = join(root, 'connection');
  cleanups.push(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const state = {
    learningId: CONNECTION_ID,
    config,
    changes: [],
    tools: [],
    oauth: {
      client: { client_id: 'owner' },
      tokens: { access_token: 'test', token_type: 'Bearer' },
    },
  };
  await writeState({ directory, state });
  const hooks = new Map<string, unknown>();
  let prepareRemoval: Parameters<OpenClawPluginApi['registerGatewayMethod']>[1];
  let cleanupError = false;
  let running = false;
  let service: OpenClawPluginService;
  type ToolFactory = (
    context: unknown,
  ) => { execute: (id: string, args: unknown) => Promise<unknown> } | null;
  const factories = new Map<string, ToolFactory>();
  const dispatched: Parameters<PluginRuntime['subagent']['run']>[0][] = [];
  const deleted: string[] = [];
  const warnings: string[] = [];
  const sessions = new Map<string, { sessionId: string; pluginOwnerId?: string }>([
    [context.sessionKey, { sessionId: context.sessionId }],
  ]);
  const transcriptReads: string[] = [];
  let acknowledged = false;
  const api = {
    on: (name: string, handler: unknown) => hooks.set(name, handler),
    registerTool: (value: ToolFactory, options: { names: string[] }) => {
      factories.set(options.names[0]!, value);
    },
    registerService: (value: OpenClawPluginService) => {
      service = value;
    },
    lifecycle: { registerRuntimeLifecycle: () => {} },
    registerGatewayMethod: (_name: string, handler: typeof prepareRemoval) => {
      prepareRemoval = handler;
    },
    logger: { warn: (warning: string) => warnings.push(warning) },
    runtime: {
      agent: {
        session: {
          getSessionEntry: ({ sessionKey }: { sessionKey: string }) => sessions.get(sessionKey),
        },
      },
      subagent: {
        run: (params: Parameters<PluginRuntime['subagent']['run']>[0]) => {
          dispatched.push(params);
          return Promise.resolve({ runId: 'run-1' });
        },
        waitForRun: () => Promise.resolve({ status: running ? 'pending' : 'ok' }),
        getSessionMessages: ({ sessionKey }: { sessionKey: string }) => {
          transcriptReads.push(sessionKey);
          return Promise.resolve({ messages });
        },
        deleteSession: (params: { sessionKey: string }) => {
          if (cleanupError) {
            return Promise.reject(new Error('cleanup still running'));
          }
          deleted.push(params.sessionKey);
          return Promise.resolve();
        },
      },
    },
  } as unknown as OpenClawPluginApi;
  registerLearning({
    api,
    directory,
    config,
    connectionId: CONNECTION_ID,
    toolNames: [
      'context_use_create_knowledge_page',
      'context_use_archive_entity',
      'context_use_search_hypermedia',
      'context_use_update_resource_collections',
      'context_use_create_collection',
    ],
  });
  const db = new LearningStore({ directory, config, connectionId: CONNECTION_ID });
  cleanups.push(() => {
    db.close();
    return Promise.resolve();
  });
  const serviceContext = { config: {}, stateDir: directory, logger: api.logger };
  cleanups.push(async () => {
    await service.stop?.(serviceContext);
  });
  const hook = (name: string, event: unknown, ctx: unknown = context) =>
    (hooks.get(name) as (event: unknown, ctx: unknown) => unknown)(event, ctx);
  const cycle = async () => {
    await service.start(serviceContext);
    // stop waits for the outstanding tick, proving shutdown leaves no in-process work.
    await service.stop?.(serviceContext);
  };
  const acknowledge = async () => {
    const sessionKey = db.current()!.sessionKey;
    await factories.get(FINISH_LEARNING_TOOL)!({ agentId: 'main', sessionKey })!.execute('finish', {
      omittedAttachments: null,
    });
    acknowledged = true;
  };
  return {
    db,
    prepareRemoval: async () => {
      let result: { ok: boolean; error?: unknown } | undefined;
      await prepareRemoval({
        respond: (ok, _payload, error) => {
          result = { ok, error };
        },
      } as Parameters<typeof prepareRemoval>[0]);
      return result;
    },
    failCleanup: (fail: boolean) => {
      cleanupError = fail;
    },
    state,
    directory,
    hook,
    cycle,
    start: () => service.start(serviceContext),
    holdRun: () => {
      running = true;
    },
    acknowledge,
    dispatched,
    deleted,
    warnings,
    sessions,
    transcriptReads,
    factories,
    get acknowledged() {
      return acknowledged;
    },
  };
}

test('turn and reset hooks capture synchronously without invoking a model, then a silent worker learns', async () => {
  const f = await fixture();
  await f.hook('agent_end', { messages, success: true });
  f.hook('before_reset', { messages, reason: 'new' });
  expect(f.dispatched).toHaveLength(0);
  expect(f.db.status().pending).toBe(1);
  await f.cycle();
  expect(f.dispatched).toHaveLength(1);
  expect(f.dispatched[0]?.deliver).toBe(false);
  expect(isSubagentSessionKey(f.dispatched[0]?.sessionKey)).toBe(true);
  expect(f.dispatched[0]?.lane).toBe('subagent');
  expect(f.dispatched[0]?.message).toContain('museum');
  expect(f.dispatched[0]?.toolsAlsoAllow).toContain(FINISH_LEARNING_TOOL);
  expect(f.dispatched[0]?.toolsAlsoAllow).not.toContain('context_use_archive_entity');
  expect(f.dispatched[0]?.toolsAlsoAllow).not.toContain('context_use_create_collection');
  await f.acknowledge();
  await f.cycle();
  expect(f.db.status().pending).toBe(0);
  expect(f.deleted).toHaveLength(1);
  expect(f.warnings).toEqual([]);
});

test('compaction captures the host transcript when the hook omits messages', async () => {
  const f = await fixture();
  await f.hook('before_compaction', { messageCount: 1 });
  expect(f.db.status().pending).toBe(1);
  expect(f.dispatched).toHaveLength(0);
});

test('automatic learning never reads or persists incognito, plugin-owned, or subagent sessions', async () => {
  const f = await fixture();
  for (const sessionKey of [
    'agent:main:dashboard:incognito-private',
    'agent:main:subagent:another-worker',
    'agent:main:recall-worker',
  ]) {
    f.sessions.set(sessionKey, {
      sessionId: 'private',
      ...(sessionKey.endsWith('recall-worker') ? { pluginOwnerId: 'another-plugin' } : {}),
    });
    const privateContext = { ...context, sessionKey };
    await f.hook('agent_end', { messages }, privateContext);
    f.hook('before_reset', { messages }, privateContext);
    await f.hook('before_compaction', { messageCount: 1 }, privateContext);
  }
  expect(f.db.status().pending).toBe(0);
  expect(f.transcriptReads).toEqual([]);
  await f.cycle();
  expect(f.dispatched).toEqual([]);
});

test('workers cannot recurse, cross agents, perform external actions, or run after account changes', async () => {
  const f = await fixture();
  await f.hook('agent_end', { messages }, { ...context, agentId: 'other' });
  await f.hook(
    'agent_end',
    { messages },
    { ...context, sessionKey: 'agent:main:subagent:context-use-learning:fake' },
  );
  expect(f.db.status().pending).toBe(0);
  f.hook('before_reset', { messages });
  await f.cycle();
  const worker = { agentId: 'main', sessionKey: f.db.current()!.sessionKey };
  for (const toolName of [
    'exec',
    'message',
    'sessions_spawn',
    'context_use_archive_entity',
    'context_use_create_collection',
  ]) {
    expect(f.hook('before_tool_call', { toolName }, worker)).toMatchObject({ block: true });
  }
  for (const toolName of [
    'context_use_create_knowledge_page',
    'context_use_search_hypermedia',
    'context_use_update_resource_collections',
  ]) {
    expect(f.hook('before_tool_call', { toolName }, worker)).toBeUndefined();
  }
  f.state.learningId = '00000000-0000-4000-8000-000000000002';
  await writeState({ directory: f.directory, state: f.state });
  expect(
    f.hook('before_tool_call', { toolName: 'context_use_create_knowledge_page' }, worker),
  ).toMatchObject({ block: true });
  await expect(
    callMemoryTool({
      directory: f.directory,
      connectionId: CONNECTION_ID,
      ...config,
      name: 'list_entities',
      arguments: {},
    }),
  ).rejects.toThrow('disconnected');
});

test('a model that finishes without acknowledging does not discard evidence', async () => {
  const f = await fixture();
  await f.hook('agent_end', { messages });
  await f.cycle();
  await f.cycle();
  expect(f.db.status().pending).toBe(1);
  expect(f.db.status().retryAt).toBeGreaterThan(Date.now());
  expect(f.warnings).toHaveLength(1);
});

test('attachment tools cannot select arbitrary paths or attachments outside their active job', async () => {
  const f = await fixture();
  expect(f.factories.get(SAVE_ATTACHMENT_TOOL)!(context)).toBeNull();
  f.hook('before_reset', { messages });
  await f.cycle();
  const worker = { agentId: 'main', sessionKey: f.db.current()!.sessionKey };
  const tool = f.factories.get(SAVE_ATTACHMENT_TOOL)!(worker)!;
  await expect(
    tool.execute('save', { attachmentId: '/private/secret', name: 'Secret' }),
  ).rejects.toThrow('not part');
  await expect(
    tool.execute('save', { attachmentId: 'another-job', name: 'Photo' }),
  ).rejects.toThrow('not part');
});

test('explicit removal cancels only its unfinished learning session and fences new captures', async () => {
  const f = await fixture();
  await f.hook('agent_end', { messages });
  await f.cycle();
  const ownedSession = f.db.current()!.sessionKey;
  expect((await f.prepareRemoval())?.ok).toBe(false);
  expect(f.deleted).toEqual([]);
  await writeFile(removalFile(f.directory), '{}');
  f.state.oauth = {} as typeof f.state.oauth;
  await writeState({ directory: f.directory, state: f.state });
  expect((await f.prepareRemoval())?.ok).toBe(true);
  expect(f.deleted).toEqual([ownedSession]);
  expect((await f.prepareRemoval())?.ok).toBe(true);
  expect(f.deleted).toEqual([ownedSession]);
  await f.hook('agent_end', { messages: [{ role: 'user', content: 'Do not learn this' }] });
  expect(f.db.status().pending).toBe(1);
});

test('failed session cancellation remains retryable and retains recovery evidence', async () => {
  const f = await fixture();
  await f.hook('agent_end', { messages });
  await f.cycle();
  await writeFile(removalFile(f.directory), '{}');
  f.failCleanup(true);
  expect((await f.prepareRemoval())?.ok).toBe(false);
  expect(f.db.status().running).toBe(true);
  f.failCleanup(false);
  expect((await f.prepareRemoval())?.ok).toBe(true);
  expect(f.deleted).toEqual([f.db.current()!.sessionKey]);
});

test('a local removal request cancels learning without a gateway RPC or further evidence capture', async () => {
  const f = await fixture();
  f.hook('before_reset', { messages });
  await f.cycle();
  const ownedSession = f.db.current()!.sessionKey;
  f.holdRun();
  await f.start();
  await writeFile(removalFile(f.directory), '{}');
  await f.hook('agent_end', { messages: [{ role: 'user', content: 'Discard this' }] });
  expect(f.db.status().pending).toBe(1);
  // The worker can finish local cleanup before the gateway's filesystem poll.
  // The missing connection still fences the old runtime and cancels its run.
  await rm(f.directory, { recursive: true, force: true });
  await rm(removalFile(f.directory), { force: true });
  const cancellationTimeoutMs = 3_000;
  const pollIntervalMs = 50;
  const deadline = Date.now() + cancellationTimeoutMs;
  while (!f.deleted.includes(ownedSession) && Date.now() < deadline) {
    await Bun.sleep(pollIntervalMs);
  }
  expect(f.deleted).toContain(ownedSession);
  expect(f.dispatched).toHaveLength(1);
});
