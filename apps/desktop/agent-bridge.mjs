import { protocol } from 'electron';

const agentScheme = 'context-agent';
export function registerAgentScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: agentScheme,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}
export function installAgentBridge({ partition, origin, local }) {
  if (partition.protocol.isProtocolHandled(agentScheme)) {
    partition.protocol.unhandle(agentScheme);
  }
  partition.protocol.handle(agentScheme, async (request) => {
    const url = new URL(request.url);
    if (
      url.host !== 'desktop' ||
      url.pathname !== '/api/agent' ||
      (request.headers.get('origin') ?? URL.parse(request.referrer)?.origin) !== origin
    ) {
      return new Response(null, { status: 403 });
    }
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, POST',
      'access-control-allow-headers': 'x-context-agent,content-type',
    };
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (
      !['GET', 'POST'].includes(request.method) ||
      request.headers.get('x-context-agent') !== '1'
    ) {
      return new Response(null, { status: 403 });
    }
    // Forward only the local agent protocol. Never send cloud cookies to loopback
    // or expose the desktop host secret to the renderer.
    const headers = {
      'x-context-agent': '1',
      'x-context-desktop': local.secret,
      accept: request.headers.get('accept') ?? 'application/json',
    };
    const type = request.headers.get('content-type');
    if (type) {
      headers['content-type'] = type;
    }
    const response = await fetch(`${local.origin}/api/agent${url.search}`, {
      method: request.method,
      headers,
      body: request.body,
      duplex: 'half',
      redirect: 'error',
      signal: request.signal,
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        ...cors,
        'content-type': response.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
      },
    });
  });
}
