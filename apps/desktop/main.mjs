import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { app, BrowserWindow, dialog, nativeTheme, session, shell } from 'electron';

import { installAgentBridge, registerAgentScheme } from './agent-bridge.mjs';
import { checkPairingTarget, cloudOrigin, loadConnection } from './connection.mjs';
import { signInToNibrun } from './login.mjs';
import metadata from './package.json' with { type: 'json' };

registerAgentScheme();
app.setName(metadata.productName);
if (!app.requestSingleInstanceLock()) {
  app.exit();
}
const directory = app.getPath('userData');
const glassPreference = join(directory, 'liquid-glass');
const glassMaterial = 'fullscreen-ui';
const icon = join(import.meta.dirname, 'icon.png');
let child;
let local;
let pairing;
let sequence = 0;
const requests = new Map();
function askHost(command) {
  const id = ++sequence;
  const { promise, resolve, reject } = Promise.withResolvers();
  requests.set(id, { resolve, reject });
  child.stdin.write(`${JSON.stringify({ ...command, id })}\n`);
  return promise;
}
let main;
let quitting = false;
const originSession = (origin) =>
  session.fromPartition(`persist:cloud-${createHash('sha256').update(origin).digest('hex')}`);

// macOS places the traffic lights in the dashboard's existing top margin.
// Other platforms report the space needed for their window controls.
const windowStyles = `
  #app > .h-dvh { padding-top: env(titlebar-area-height, 0px); }
  #app::before {
    content: "";
    position: fixed;
    inset: 0 0 auto;
    height: env(titlebar-area-height, 20px);
    app-region: drag;
  }
`;

function createWindow({ origin, partition, callback, getPending }) {
  const supportsGlass = process.platform === 'darwin' && !callback;
  let glass = supportsGlass && existsSync(glassPreference);
  const window = new BrowserWindow({
    width: 1220,
    height: 835,
    minWidth: 680,
    minHeight: 520,
    icon,
    backgroundColor: supportsGlass ? '#00000000' : undefined,
    vibrancy: glass ? glassMaterial : undefined,
    visualEffectState: supportsGlass ? 'active' : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform !== 'darwin',
    autoHideMenuBar: true,
    webPreferences: {
      session: partition,
      preload: !callback ? join(import.meta.dirname, 'preload.cjs') : undefined,
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
    },
  });
  const isWorkspace = (event) =>
    !callback &&
    event.senderFrame === window.webContents.mainFrame &&
    URL.parse(event.senderFrame.url)?.origin === origin;
  window.webContents.ipc.on('desktop:window', (event) => {
    if (!isWorkspace(event)) {
      event.returnValue = null;
      return;
    }
    event.returnValue = {
      local: getPending && window === main ? { pending: getPending() } : undefined,
      linked: !getPending,
      glass: supportsGlass ? glass : undefined,
    };
  });
  if (supportsGlass) {
    let theme = 'system';
    window.webContents.ipc.on('desktop:theme', (...args) => {
      const [event, value] = args;
      if (!isWorkspace(event) || !['light', 'dark', 'system'].includes(value)) {
        return;
      }
      theme = value;
      if (glass) {
        nativeTheme.themeSource = theme;
      }
    });
    window.webContents.ipc.handle('desktop:glass', async (...args) => {
      const [event, enabled] = args;
      if (!isWorkspace(event) || typeof enabled !== 'boolean') {
        throw new Error('Unexpected request');
      }
      if (enabled === glass) {
        return;
      }
      if (enabled) {
        await writeFile(glassPreference, '');
      } else {
        await rm(glassPreference, { force: true });
      }
      glass = enabled;
      nativeTheme.themeSource = glass ? theme : 'system';
      window.setVibrancy(glass ? glassMaterial : null);
    });
  }
  window.webContents.on('dom-ready', () => {
    window.webContents.insertCSS(windowStyles).catch((error) => {
      if (!window.isDestroyed()) {
        console.error(error.message);
      }
    });
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (new URL(url).protocol === 'https:') {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  const protect = (event) => {
    const target = new URL(event.url);
    if (target.origin === origin) {
      return;
    }
    event.preventDefault();
    if (callback && target.origin === callback.origin && target.pathname === callback.pathname) {
      void shell.openExternal(target.href);
      window.close();
    }
  };
  window.webContents.on('will-navigate', protect);
  window.webContents.on('will-redirect', protect);
  // The agent consent window shares the local session with the dashboard.
  const allowed = ({ contents, permission, details }) =>
    permission === 'clipboard-sanitized-write' &&
    contents === main?.webContents &&
    details.isMainFrame &&
    URL.parse(details.requestingUrl)?.origin === origin;
  // biome-ignore lint/complexity/useMaxParams: Electron permission callback
  partition.setPermissionCheckHandler((contents, permission, _origin, details) =>
    allowed({ contents, permission, details }),
  );
  // biome-ignore lint/complexity/useMaxParams: Electron permission callback
  partition.setPermissionRequestHandler((contents, permission, done, details) =>
    done(allowed({ contents, permission, details })),
  );
  return window;
}
async function cloud(origin) {
  const partition = originSession(origin);
  const cookies = await partition.cookies.get({ url: origin });
  const sessionCookie = cookies.find(
    (cookie) => cookie.name === '__Secure-better-auth.session_token',
  );
  if (sessionCookie) {
    await askHost({
      type: 'attach',
      origin,
      cookie: `${sessionCookie.name}=${sessionCookie.value}`,
    });
  }
  installAgentBridge({ partition, origin, local });
  const window = createWindow({ origin, partition });
  await window.loadURL(`${origin}/app`);
  for (const previous of BrowserWindow.getAllWindows()) {
    if (previous.webContents.session === local?.session) {
      previous.close();
    }
  }
  main = window;
  // Passkeys belong in the system browser, including after a session is revoked.
  const reconnect = () => {
    if (main !== window || quitting) {
      return;
    }
    const url = new URL(window.webContents.getURL());
    if (url.origin === origin && url.pathname === '/app/login') {
      void ready({ message: local, connection: { state: 'connected', origin } }).catch(fatal);
    }
  };
  window.webContents.on('did-navigate-in-page', reconnect);
  window.webContents.on('did-navigate', reconnect);
  reconnect();
}
function trusted(event) {
  if (
    event.senderFrame !== main?.webContents.mainFrame ||
    new URL(event.senderFrame.url).origin !== local.origin
  ) {
    throw new Error('Unexpected request');
  }
}
async function begin({ event, value }) {
  trusted(event);
  const origin = cloudOrigin(value);
  const connection = await loadConnection(directory);
  checkPairingTarget({ connection, origin });
  if (!connection && !(await askHost({ type: 'empty' })).empty) {
    throw new Error('Only an empty workspace can connect to an existing instance.');
  }
  const bytes = 32;
  const matchLength = 8;
  const verifier = randomBytes(bytes).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(bytes).toString('base64url');
  pairing = { origin, verifier, state };
  const page = new URL('/app/settings/clients', origin);
  page.searchParams.set('challenge', challenge);
  page.searchParams.set('state', state);
  page.searchParams.set('requestedAt', String(Date.now()));
  await shell.openExternal(page.href);
  return state.slice(0, matchLength);
}

async function confirm({ event, code, name }) {
  trusted(event);
  if (!pairing) {
    throw new Error('Start a new connection.');
  }
  const { origin, verifier, state } = pairing;
  pairing = undefined;
  const network = originSession(origin);
  const response = await network.fetch(`${origin}/api/auth/electron/token`, {
    method: 'POST',
    redirect: 'error',
    credentials: 'include',
    headers: {
      origin,
      'content-type': 'application/json',
      'x-context-client-name': encodeURIComponent(name),
    },
    body: JSON.stringify({ token: code.trim(), state, code_verifier: verifier }),
  });
  if (!response.ok) {
    throw new Error('Invalid or expired code. Start the connection again.');
  }
  const cookies = await network.cookies.get({ url: origin });
  const authCookie = cookies.find((cookie) => cookie.name === '__Secure-better-auth.session_token');
  if (!authCookie) {
    throw new Error('Could not establish a cloud session.');
  }
  await askHost({ type: 'pair', origin, cookie: `${authCookie.name}=${authCookie.value}` });
  await cloud(origin);
}

async function approve({ code, url }) {
  const choice = await dialog.showMessageBox(main, {
    message: 'Move this workspace to the cloud?',
    detail: `Confirm ${code} in your browser. Your private pages, revisions and files will be uploaded to your own Context Use cloud instance. Agent conversations stay on this Mac. Local editing will pause until setup finishes.`,
    buttons: ['Cancel', 'Sign in with browser'],
    defaultId: 0,
    cancelId: 0,
  });
  if (choice.response !== 1) {
    throw new Error('Deployment cancelled.');
  }
  await shell.openExternal(url);
}

function openChatGPT(message) {
  if (
    message.type === 'chatgpt' &&
    local &&
    new URL(message.url).origin === 'https://auth.openai.com'
  ) {
    void shell.openExternal(message.url).catch(() => {
      dialog.showErrorBox('Context Use', 'Could not open your browser.');
    });
  }
}
function openWorkspace({ message, connection }) {
  if (connection?.state === 'connected') {
    local = message;
    return cloud(connection.origin);
  }
  return ready({ message, connection });
}

async function desktop(connection) {
  const stdio = ['pipe', 'pipe', 'inherit'];
  const host = app.isPackaged
    ? spawn(join(process.resourcesPath, 'context-use-host'), [directory], { cwd: directory, stdio })
    : spawn('bun', ['host.ts', directory], { cwd: import.meta.dirname, stdio });
  child = host;
  host.on('error', fatal);
  host.on('exit', () => {
    if (!quitting && child === host) {
      fatal(
        new Error(
          local
            ? 'Local workspace stopped.'
            : 'Could not start the local workspace. Check port 38767.',
        ),
      );
    }
  });
  for await (const line of createInterface({ input: host.stdout })) {
    if (!line.startsWith('desktop:')) {
      continue;
    }
    const message = JSON.parse(line.slice('desktop:'.length));
    if (message.type === 'ready') {
      // Keep reading stdout while the linked window waits for the host to attach.
      void openWorkspace({ message, connection }).catch(fatal);
    }
    openChatGPT(message);
    if (message.type === 'authorize' && local && !requests.size) {
      void authorize(message).catch((error) => console.error(error.message));
    }
    const pending = requests.get(message.id);
    if (pending) {
      requests.delete(message.id);
      if (message.error) {
        pending.reject(new Error(message.error));
      } else {
        pending.resolve(message);
      }
    }
  }
}

function fatal(error) {
  if (quitting) {
    return;
  }
  dialog.showErrorBox('Context Use', error.message);
  app.quit();
}
app.on('second-instance', () => main?.focus());
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  child?.stdin.end();
  child = undefined;
});
app
  .whenReady()
  .then(async () => {
    app.dock?.setIcon(icon);
    const connection = await loadConnection(directory);
    return desktop(connection);
  })
  .catch(fatal);

async function authorize(message) {
  const url = new URL(message.url);
  const redirect = url.searchParams.get('redirect_uri');
  if (!redirect || url.origin !== local.origin) {
    return;
  }
  const target = URL.parse(redirect);
  if (
    target?.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
  ) {
    return;
  }
  const consent = createWindow({
    origin: local.origin,
    partition: local.session,
    callback: target,
  });
  await consent.loadURL(url.href);
}

async function ready({ message, connection }) {
  const { origin, secret } = message;
  const partition = session.fromPartition('desktop');
  local = { origin, secret, session: partition };
  // biome-ignore lint/complexity/useMaxParams: Electron request callback
  partition.webRequest.onBeforeSendHeaders((details, done) => {
    if (new URL(details.url).origin === origin) {
      details.requestHeaders['x-context-desktop'] = secret;
    }
    done({ requestHeaders: details.requestHeaders });
  });
  let failure;
  function getPending() {
    if (!connection) {
      return null;
    }
    if (connection.state === 'connected') {
      return { state: 'reconnecting', origin: connection.origin };
    }
    if (connection.state === 'pairing') {
      return { state: 'pairing', origin: connection.origin, setupCode: connection.setupCode };
    }
    return { state: 'deploying', error: failure };
  }
  const previous = main;
  main = createWindow({ origin, partition, getPending });
  previous?.close();
  const ipc = main.webContents.ipc;
  ipc.handle('desktop:deploy', async (event) => {
    trusted(event);
    if (connection && connection.state !== 'deploying') {
      throw new Error('Finish connecting to your cloud instance.');
    }
    const token = await signInToNibrun(approve);
    try {
      await askHost({ type: 'deploy', token });
    } catch (error) {
      if (connection || !(await loadConnection(directory))) {
        throw error;
      }
      failure = error.message;
    }
    connection = await loadConnection(directory);
    await main.loadURL(`${origin}/app/settings/clients`);
  });
  ipc.handle('desktop:empty', async (event) => {
    trusted(event);
    return (await askHost({ type: 'empty' })).empty;
  });
  ipc.handle('desktop:connect', (...args) => {
    const [event, value] = args;
    return begin({ event, value });
  });
  ipc.handle('desktop:confirm', (...args) => {
    const [event, { code, name }] = args;
    return confirm({ event, code, name });
  });
  await main.loadURL(origin + (connection ? '/app/settings/clients' : '/app'));
}
