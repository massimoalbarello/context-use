import { Elysia } from 'elysia';
import { elysiaErrorHandler } from '#backend/lib/errors.ts';
import type { McpTransportContract } from '#backend/lib/mcp/transport.ts';
import { createWorkspaceController } from './api/controller.ts';
import type { AssetTransferCapabilitiesContract } from './mcp/assets/transfer-capabilities.ts';
import { createAssetTransferController } from './mcp/assets/transfer-controller.ts';
import { createMcpController } from './mcp/controller.ts';

const agentAuth = new Set([
  '/api/auth/jwks',
  '/api/auth/oauth2/register',
  '/api/auth/oauth2/token',
  '/api/auth/oauth2/revoke',
  '/.well-known/oauth-authorization-server',
  '/.well-known/oauth-authorization-server/api/auth',
  '/.well-known/oauth-protected-resource/mcp',
]);

export function localTransport(
  input: Omit<Parameters<typeof createWorkspaceController>[0], 'apiKeysService'> & {
    cookie: string;
    origin: string;
    mcpTransport: McpTransportContract;
    assetTransferCapabilities: AssetTransferCapabilitiesContract;
  },
) {
  const { auth, origin, cookie } = input;
  const dashboard = new Elysia({ prefix: '/api' })
    .onError(elysiaErrorHandler)
    .use(createWorkspaceController({ ...input, apiKeysService: null }));
  const agents = new Elysia()
    .onError(elysiaErrorHandler)
    .use(
      createMcpController({
        auth,
        clientAuthorizationsService: input.mcpClientAuthorizationsService,
        transport: input.mcpTransport,
      }),
    )
    .use(
      createAssetTransferController({
        assetsService: input.assetsService,
        transferCapabilities: input.assetTransferCapabilities,
      }),
    );
  return {
    // Only the trusted local UI has this channel. A loopback address is not proof of ownership.
    dashboard(request: Request) {
      const url = new URL(request.url);
      if (
        url.origin !== origin ||
        (request.headers.has('origin') && request.headers.get('origin') !== origin)
      ) {
        return new Response(null, { status: 403 });
      }
      const headers = new Headers(request.headers);
      headers.set('cookie', cookie);
      const trusted = new Request(request, { headers });
      if (
        [
          '/api/auth/get-session',
          '/api/auth/oauth2/authorize',
          '/api/auth/oauth2/consent',
        ].includes(url.pathname)
      ) {
        return auth.handler(trusted);
      }
      return dashboard.fetch(trusted);
    },
    agent(request: Request) {
      const url = new URL(request.url);
      if (url.origin !== origin) {
        return new Response(null, { status: 403 });
      }
      if (agentAuth.has(url.pathname)) {
        const headers = new Headers(request.headers);
        headers.delete('cookie');
        return auth.handler(new Request(request, { headers }));
      }
      return agents.fetch(request);
    },
  };
}
