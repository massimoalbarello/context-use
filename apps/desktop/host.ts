import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createLocalWorkspace, maxRequestBodySize } from '@context-use/context-use';
import { readAssets } from '@context-use/context-use/embedded-files';
import { desktopAgent } from '@repo/agent/controller';
import { loadConnection } from './connection.mjs';
import { deployWorkspace } from './deployment.ts';
import { linkedWorkspace } from './linked-agent.ts';
import { finishPairing } from './pairing.ts';

const directory = process.argv[2]!;
const dataDirectory = join(directory, 'workspace');
const assets = readAssets({
  folderName: 'public',
  folder: join(import.meta.dir, '../web/dist/instance/public'),
});
if (!assets.has('index.html')) {
  throw new Error('Build the dashboard before opening the desktop app.');
}
const SECRET_BYTES = 32;

const secret = randomBytes(SECRET_BYTES).toString('hex');
const publicUrl = new URL('http://127.0.0.1:38767');
const authPages = { login: '/app/login', consent: '/app/mcp/authorize' };
type Workspace = Awaited<ReturnType<typeof createLocalWorkspace>>;
let workspace: Workspace | undefined;
let agent: ReturnType<typeof desktopAgent> | undefined;

async function startWorkspace() {
  workspace = await createLocalWorkspace({ publicUrl, dataDirectory, authPages });
  agent = startAgent(workspace);
}
function startAgent(workspace: Parameters<typeof desktopAgent>[0]['workspace']) {
  return desktopAgent({
    directory,
    workspace,
    origin: publicUrl.origin,
    open: (url) => send({ type: 'chatgpt', url }),
  });
}

let pending = 0;
let idle: (() => void) | undefined;
let moving = false;
const shutdown = new AbortController();

function send(message: object) {
  if (shutdown.signal.aborted) {
    return;
  }
  process.stdout.write(`desktop:${JSON.stringify(message)}\n`);
}

function dashboardAsset(path: string) {
  const asset = assets.get(
    path.startsWith('/app/') || path === '/app' ? 'index.html' : path.slice(1),
  );
  if (asset) {
    return new Response(asset, {
      headers: {
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      },
    });
  }
}

async function serve(request: Request) {
  const url = new URL(request.url);
  if (url.origin !== publicUrl.origin || request.headers.get('host') !== publicUrl.host) {
    return new Response(null, { status: 403 });
  }
  const path = url.pathname;
  const local = request.headers.get('x-context-desktop') === secret;
  if (local && request.method === 'GET') {
    const asset = dashboardAsset(path);
    if (asset) {
      return asset;
    }
  }
  if (workspace && !local && request.method === 'GET' && path === '/api/auth/oauth2/authorize') {
    send({ type: 'authorize', url: url.href });
    return new Response('Continue in Context Use Desktop to approve this agent.');
  }
  pending++;
  try {
    const result = await agent?.fetch({ request, local });
    if (result) {
      return result;
    }
    if (!workspace) {
      return new Response(null, { status: 503 });
    }
    return await (local ? workspace.dashboard(request) : workspace.agent(request));
  } finally {
    if (--pending === 0) {
      idle?.();
    }
  }
}

async function pause() {
  const local = workspace;
  workspace = undefined;
  if (pending) {
    await new Promise<void>((resolve) => {
      idle = resolve;
    });
  }
  try {
    await agent?.close();
    agent = undefined;
    return (await local?.isEmpty()) ?? false;
  } finally {
    await local?.close();
  }
}

type Command = { id: number } & (
  | { type: 'attach'; origin: string; cookie: string }
  | { type: 'empty' }
  | { type: 'deploy'; token: string }
  | { type: 'pair'; origin: string; cookie: string }
);

async function attach(command: Extract<Command, { type: 'attach' }>) {
  const linked = await loadConnection(directory);
  if (linked?.state !== 'connected' || linked.origin !== command.origin) {
    throw new Error('Unpaired workspace');
  }
  await pause();
  agent = startAgent(linkedWorkspace({ ...command, localWorkspaceId: linked.localWorkspaceId }));
}

async function handle(command: Command) {
  const { id } = command;
  if (moving) {
    send({ id, error: 'A connection is already in progress.' });
    return;
  }
  moving = true;
  try {
    if (command.type === 'empty') {
      send({ id, empty: (await workspace?.isEmpty()) ?? false });
      return;
    }
    if (command.type === 'attach') {
      await attach(command);
      send({ id });
      return;
    }
    const localWorkspaceId = workspace?.workspaceId;
    const empty = await pause();
    if (command.type === 'deploy') {
      await deployWorkspace({
        directory,
        dataDirectory,
        localWorkspaceId,
        token: command.token,
        signal: shutdown.signal,
      });
    } else {
      await finishPairing({ directory, origin: command.origin, cookie: command.cookie, empty });
    }
    send({ id });
  } catch (error) {
    if (!shutdown.signal.aborted && !workspace && !(await loadConnection(directory))) {
      await startWorkspace();
    }
    send({ id, error: error instanceof Error ? error.message : 'Connection failed.' });
  } finally {
    moving = false;
  }
}

const server = Bun.serve({
  hostname: publicUrl.hostname,
  port: Number(publicUrl.port),
  maxRequestBodySize,
  fetch: serve,
});
const connection = await loadConnection(directory);
if (!connection) {
  await startWorkspace();
}
send({ type: 'ready', origin: publicUrl.origin, secret });
const messages = createInterface({ input: process.stdin });
messages.on('line', (line) => {
  void handle(JSON.parse(line));
});
messages.on('close', async () => {
  shutdown.abort();
  await server.stop(true);
  await pause();
});
