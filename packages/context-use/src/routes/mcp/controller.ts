import { Elysia } from 'elysia';
import { type Auth, MCP_ROUTE_PATH } from '#backend/lib/auth/better-auth.ts';
import { createAuthPlugin } from '#backend/lib/auth/plugin.ts';
import { elysiaErrorHandler, ForbiddenError } from '#backend/lib/errors.ts';
import type { McpTransportContract } from '#backend/lib/mcp/transport.ts';
import type { McpClientAuthorizationsServiceContract } from '#backend/services/mcp-client-authorizations/service.ts';

function unauthorizedClientResponse(resource: URL): Response {
  const resourceMetadata = new URL(
    `/.well-known/oauth-protected-resource${MCP_ROUTE_PATH}`,
    resource.origin,
  );
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: { code: -32_001, message: 'MCP client is not authorized' },
      id: null,
    }),
    {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'www-authenticate': `Bearer error="invalid_token", resource_metadata="${resourceMetadata.href}"`,
      },
    },
  );
}

export function createMcpController({
  auth,
  clientAuthorizationsService,
  transport,
}: {
  auth: Auth;
  clientAuthorizationsService: McpClientAuthorizationsServiceContract;
  transport: McpTransportContract;
}) {
  const protectedRequest = auth.protectMcpRequest({
    handler: async ({ request, token }) => {
      const principal = await clientAuthorizationsService.authenticate({
        ownerId: token.ownerId,
        oauthClientId: token.oauthClientId,
        clientAuthorizationId: token.clientAuthorizationId,
      });
      if (!principal || principal.clientAuthorizationId !== token.clientAuthorizationId) {
        return unauthorizedClientResponse(token.resource);
      }
      return await transport.fetch({
        request,
        accessToken: token.token,
        oauthClientId: token.oauthClientId,
        scopes: token.scopes,
        expiresAt: token.expiresAt,
        resource: token.resource,
        principal,
      });
    },
  });

  return new Elysia().post(MCP_ROUTE_PATH, ({ request }) => protectedRequest(request), {
    parse: 'none',
    detail: { hide: true },
  });
}

export function createAgentMcpController({
  auth,
  ownerId,
  mcp,
}: {
  auth: Auth;
  ownerId: string;
  mcp: (request: Request) => Promise<Response>;
}) {
  return new Elysia({ prefix: '/api/agent' })
    .onError(elysiaErrorHandler)
    .use(createAuthPlugin({ auth }))
    .guard({ auth: true, detail: { hide: true } })
    .onBeforeHandle(({ user, set }) => {
      if (user.id !== ownerId) {
        throw new ForbiddenError();
      }
      set.headers['cache-control'] = 'no-store';
    })
    .post('/mcp', ({ request }) => mcp(request), { parse: 'none' });
}
