import type { AgentWorkspace } from '@context-use/context-use';
import { chatGPT, keychain } from './chatgpt.ts';
import { type Account, openClient } from './client.ts';
import { conversationContext } from './context.ts';
import { agentEvents } from './events.ts';
import { callbackPath, ReconnectRequired } from './oauth.ts';
import {
  type AgentActivity,
  type AgentCommand,
  type AgentState,
  type ChatMessage,
  commandSchema,
  type FileRequest,
} from './protocol.ts';
import { runAgent, type Workspace } from './run.ts';
import { type AgentConnection, agentSession } from './session.ts';

const turnTimeout = 600_000;
const agentPath = '/api/agent';

type Local = { origin: string; open: (url: string) => void };
export type AgentHost = Pick<AgentWorkspace, 'agent'> & {
  workspaceId: string;
  toolsForAgent(providerName: string): Workspace['tools'] | Promise<Workspace['tools']>;
  closeTools?(): Promise<void>;
};

type Host = Local & { workspace: AgentHost };

export function desktopAgent({ directory, ...input }: Host & { directory: string }) {
  return createAgent({
    ...input,
    async connect() {
      const client = await openClient({ directory, workspaceId: input.workspace.workspaceId });
      return { client, provider: chatGPT(keychain(client.keychainId)) };
    },
  });
}

// Opening the private database and Keychain must never block the workspace.
export function createAgent({
  connect,
  ...host
}: Host & { connect: () => Promise<AgentConnection> }) {
  let active: Promise<Awaited<ReturnType<typeof runtime>> | undefined> | undefined;
  async function start() {
    const connection = await connect();
    try {
      return await runtime({ ...host, ...connection });
    } catch (error) {
      connection.client.close();
      throw error;
    }
  }
  return {
    async fetch({ request, local }: { request: Request; local: boolean }) {
      const url = new URL(request.url);
      if (url.pathname === callbackPath && request.method === 'GET') {
        return (
          (await active)?.callback(url) ??
          new Response('Invalid or expired request.', { status: 400 })
        );
      }
      if (url.pathname !== agentPath) {
        return;
      }
      if (
        !local ||
        (request.headers.has('origin') && request.headers.get('origin') !== host.origin) ||
        request.headers.get('x-context-agent') !== '1'
      ) {
        return new Response(null, { status: 403 });
      }
      active ??= start().catch(() => {
        active = undefined;
        return undefined;
      });
      const agent = await active;
      return agent ? agent.dashboard(request) : new Response(null, { status: 503 });
    },
    async close() {
      const agent = await active;
      await agent?.close();
    },
  };
}

async function runtime({ workspace, client, provider, origin, open }: Host & AgentConnection) {
  const store = client.conversation;
  const events = agentEvents();
  const session = await agentSession({
    client,
    provider,
    origin,
    open,
    finish: () => events.finish(state),
  });
  let status: string | undefined;
  let latest: AgentActivity | undefined;
  let error: string | undefined;
  let output: ChatMessage | undefined;
  let run: Promise<void> | undefined;
  let controller: AbortController | undefined;
  let pending: { request: FileRequest; resolve: (file: File) => void } | undefined;

  function stop() {
    session.stop();
    controller?.abort();
  }
  function activity(title: string) {
    status = title;
    events.publish({ type: 'progress', status, activity: latest, upload: pending?.request });
  }
  function state(): AgentState {
    const visible = session.account ? store.history() : undefined;
    return {
      account: session.account?.label,
      accounts: session.accounts(),
      before: visible?.before,
      connectionId: session.connectionId,
      messages: [...(visible?.messages ?? []), ...(output ? [output] : [])],
      status: status ?? session.status,
      activity: latest,
      error: error ?? session.error,
      upload: pending?.request,
    };
  }
  async function send({ owner, abort }: { owner: Account; abort: AbortController }) {
    const reply: ChatMessage = { role: 'assistant', text: '', addresses: [] };
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(turnTimeout)]);
    const details: AgentActivity = { tools: [], callingTool: false, reasoningTokens: 0 };
    latest = details;
    status = 'Connecting…';
    output = reply;
    try {
      const intelligence = await provider.model({ account: owner, signal });
      const messages = await conversationContext({
        store,
        intelligence,
        signal,
        activity,
      });
      activity('Thinking…');
      await runAgent({
        workspace: {
          tools: await workspace.toolsForAgent(provider.identity.name),
          agent: workspace.agent,
        },
        intelligence,
        signal,
        messages,
        publish: events.publish,
        reply,
        activity(part) {
          if ('title' in part) {
            details.tools.push(part);
            details.callingTool = true;
            activity(part.title);
          } else {
            details.callingTool = false;
            details.reasoningTokens += part.reasoningTokens;
            activity('Thinking…');
          }
        },
        async chooseFile(request) {
          signal.throwIfAborted();
          if (pending) {
            throw new Error('Already choosing a file.');
          }
          const { promise, resolve, reject } = Promise.withResolvers<File>();
          pending = { request, resolve };
          activity('Choose a file to upload');
          const cancel = () => reject(signal.reason);
          signal.addEventListener('abort', cancel, { once: true });
          try {
            return await promise;
          } finally {
            signal.removeEventListener('abort', cancel);
            pending = undefined;
            if (!signal.aborted) {
              activity('Uploading…');
            }
          }
        },
      });
    } catch (cause) {
      if (cause instanceof ReconnectRequired) {
        latest = undefined;
        session.reconnect();
      } else if (!abort.signal.aborted) {
        provider.invalidateAccess();
        error =
          'The agent couldn’t finish. Check your connection and ChatGPT usage. Review History before retrying.';
      }
    } finally {
      details.callingTool = false;
      if (signal.aborted) {
        error = 'Stopped. Any saved changes are still in History.';
      }
      if (reply.text || reply.addresses.length) {
        store.append({ provider: owner.provider, account: owner.subject, message: reply });
      }
    }
  }
  function upload({ id, file }: { id: string; file: FormDataEntryValue | null }) {
    if (pending?.request.id !== id || !(file instanceof File)) {
      return false;
    }
    pending.resolve(file);
    return true;
  }
  function command({ action, file }: { action: AgentCommand; file: FormDataEntryValue | null }) {
    if (action.action === 'stop') {
      stop();
      return true;
    }
    if (action.action === 'upload') {
      return upload({ id: action.id, file });
    }
    if (status || session.status) {
      return false;
    }
    error = undefined;
    if (action.action === 'connect') {
      return session.connect(action.registration);
    }
    const { account, connectionId } = session;
    if (!account || action.connectionId !== connectionId) {
      return false;
    }
    if (action.action === 'disconnect') {
      latest = undefined;
      return session.disconnect();
    }
    session.clearError();
    return start({ owner: account, text: action.text });
  }
  function start({ owner, text }: { owner: Account; text: string }) {
    store.append({
      provider: owner.provider,
      account: owner.subject,
      message: { role: 'user', text, addresses: [] },
    });
    controller = new AbortController();
    run = send({ owner, abort: controller })
      .catch(() => {
        error = 'Couldn’t save this conversation.';
      })
      .finally(() => {
        output = undefined;
        status = undefined;
        controller = undefined;
        events.finish(state);
      });
    return true;
  }
  async function submit(request: Request) {
    const body = await request.formData();
    const action = commandSchema.parse(JSON.parse(String(body.get('command'))));
    const result = await command({ action, file: body.get('file') });

    if (!result) {
      return new Response(null, { status: 409 });
    }
  }
  function read(request: Request) {
    if (request.headers.get('accept') === 'text/event-stream') {
      return events.subscribe({ state: state(), expire: session.expire });
    }
    const query = new URL(request.url).searchParams;
    if (!query.has('before')) {
      return Response.json(state(), { headers: { 'cache-control': 'no-store' } });
    }
    const before = Number(query.get('before'));
    if (
      !session.account ||
      session.connectionId !== query.get('connectionId') ||
      !Number.isSafeInteger(before) ||
      before < 1
    ) {
      return new Response(null, { status: 409 });
    }
    return Response.json(store.history(before), {
      headers: { 'cache-control': 'no-store' },
    });
  }
  async function dashboard(request: Request) {
    session.expire();
    try {
      if (request.method === 'GET') {
        return read(request);
      }
      if (request.method !== 'POST') {
        return new Response(null, { status: 405 });
      }
      const response = await submit(request);
      if (!status && !session.status) {
        events.finish(state);
      }
      return response ?? Response.json(state(), { headers: { 'cache-control': 'no-store' } });
    } catch {
      return new Response(null, { status: 400 });
    }
  }
  return {
    dashboard,
    callback: session.callback,
    async close() {
      stop();
      try {
        await run;
        events.finish(state);
        await workspace.closeTools?.();
      } finally {
        provider.invalidateAccess();
        client.close();
      }
    },
  };
}
