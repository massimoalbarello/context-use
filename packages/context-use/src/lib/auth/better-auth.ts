import type { CimdOptions } from '@better-auth/cimd';
import { cimd } from '@better-auth/cimd';
import { mcp, requireMcpAuth } from '@better-auth/mcp';
import { getOAuthProviderState } from '@better-auth/oauth-provider';
import { passkey } from '@better-auth/passkey';
import { bunSqlAdapter } from '@ilbertt/better-auth-bun-sql';
import { decodeClientDataJSON } from '@simplewebauthn/server/helpers';
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  isAPIError,
} from 'better-auth/api';
import { makeSignature } from 'better-auth/crypto';
import { jwt } from 'better-auth/plugins';
import type { SQL } from 'bun';
import type { OpenAPIV3 } from 'openapi-types';
import { API_PATH } from '#backend/lib/api-path.ts';
import {
  authorizeOwnerPasskeyRegistration,
  OWNER_DISPLAY_NAME,
  OWNER_SYNTHETIC_EMAIL,
  OWNER_USER_ID,
  OwnerRegistrationError,
  ownerRegistrationUser,
} from '#backend/lib/auth/owner-registration.ts';
import {
  consumePasskeyChangeApproval,
  passkeyChangeApproval,
  requireOwnerSession,
} from '#backend/lib/auth/passkey-changes.ts';
import { passkeyConfiguration } from '#backend/lib/auth/passkey-configuration.ts';
import { createLogger } from '#backend/lib/logger.ts';
import { createRequestLogger, type RequestLogger } from '#backend/lib/request-logger.ts';
import { mcpClientAuthorizationId } from '#backend/models/mcp-client-authorizations/authorization-id.ts';
import { MCP_CODE_CHALLENGE_PATTERN } from '#backend/models/mcp-client-authorizations/model.ts';
import { clientSessions } from './client-sessions.ts';

export const AUTH_ROUTE_PATH = '/auth';
export const MCP_ROUTE_PATH = '/mcp';
export const MCP_SCOPE = 'mcp';

export function mcpServerUrl({ baseUrl }: { baseUrl: URL }): string {
  return new URL(MCP_ROUTE_PATH, baseUrl.origin).href;
}

const ACCESS_TOKEN_LIFETIME_SECONDS = 300;
const REFRESH_TOKEN_LIFETIME_SECONDS = 315_360_000;
const REFRESH_TOKEN_RETRY_SECONDS = 30;

const BETTER_AUTH_API_BASE_PATH = `${API_PATH}${AUTH_ROUTE_PATH}`;
const BETTER_AUTH_TABLES_PREFIX = 'auth_';
const PASSKEY_RELYING_PARTY_NAME = 'Context Use';
const HTTP_OK = 200;
const HTTP_SERVER_ERROR = 500;
const PASSKEY_DELETE_PATH = '/passkey/delete-passkey';

function passkeyIdForDeletion(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('id' in body) || typeof body.id !== 'string') {
    return null;
  }
  return body.id;
}

function ownerRegistrationApiError(error: unknown): never {
  if (!(error instanceof OwnerRegistrationError)) {
    throw error;
  }

  const status =
    error.code === 'owner_registration_state_invalid'
      ? 'INTERNAL_SERVER_ERROR'
      : error.code === 'user_verification_required'
        ? 'UNAUTHORIZED'
        : 'FORBIDDEN';
  throw APIError.from(status, { code: error.code, message: error.message });
}

type McpAuthorizationIdResolver = (input: {
  ownerId: string;
  oauthClientId: string;
  clientAuthorizationId: string;
}) => Promise<string | null>;

async function mcpAuthorizationRequest(ownerId: string) {
  const state = await getOAuthProviderState();
  const query = new URLSearchParams(state?.query);
  const oauthClientId = query.get('client_id');
  const codeChallenge = query.get('code_challenge');
  if (
    !oauthClientId ||
    !codeChallenge ||
    !MCP_CODE_CHALLENGE_PATTERN.test(codeChallenge) ||
    query.get('code_challenge_method') !== 'S256'
  ) {
    throw new APIError('BAD_REQUEST', {
      error: 'invalid_request',
      error_description: 'An MCP authorization requires an S256 PKCE challenge.',
    });
  }
  return {
    ownerId,
    oauthClientId,
    clientAuthorizationId: mcpClientAuthorizationId({ ownerId, oauthClientId, codeChallenge }),
  };
}

function requireSetupCode({
  ownerSetupHash,
  request,
}: {
  ownerSetupHash?: string;
  request?: Request;
}) {
  if (ownerSetupHash === undefined) {
    return;
  }
  const code = request?.headers.get('x-context-setup-code');
  if (!code || Bun.SHA256.hash(code, 'hex') !== ownerSetupHash) {
    throw APIError.from('FORBIDDEN', {
      code: 'invalid_setup_code',
      message: 'Enter the setup code shown in Context Use Desktop.',
    });
  }
}

export function createAuthOptions({
  requestLogger = createRequestLogger(createLogger({ scope: 'oauth' })),
  database,
  baseUrl,
  nibrunHostname,
  ownerSetupHash,
  pendingClaim,
  secret,
  fetchClientMetadataResource,
  getMcpAuthorizationId,
  authPages,
}: {
  requestLogger?: RequestLogger;
  authPages: { login: string; consent: string };
  database: SQL;
  baseUrl: URL;
  nibrunHostname?: string;
  ownerSetupHash?: string;
  pendingClaim?: () => Promise<boolean>;
  secret: string;
  fetchClientMetadataResource: CimdOptions['fetchClientMetadataResource'];
  getMcpAuthorizationId: McpAuthorizationIdResolver;
}) {
  const mcpResource = mcpServerUrl({ baseUrl });
  const passkeys = passkeyConfiguration({ baseUrl, nibrunHostname });
  const { rpID, origins: trustedOrigins } = passkeys;
  return {
    database: bunSqlAdapter({ sql: database, tablesPrefix: BETTER_AUTH_TABLES_PREFIX }),
    // The origin, never the href: better-auth drops `basePath` entirely when the base URL already
    // carries a path, so a `BASE_URL` with one would silently move every auth route.
    baseURL: baseUrl.origin,
    trustedOrigins,
    basePath: BETTER_AUTH_API_BASE_PATH,
    disabledPaths: [
      '/list-sessions',
      '/revoke-session',
      '/revoke-sessions',
      '/revoke-other-sessions',
    ],
    secret,
    hooks: {
      after: createAuthMiddleware((ctx) => {
        if (ctx.path !== '/oauth2/token' || !ctx.request) {
          return Promise.resolve();
        }
        const error = isAPIError(ctx.context.returned) ? ctx.context.returned : undefined;
        const status = error?.statusCode ?? HTTP_OK;
        const grantType =
          ctx.body?.grant_type === 'refresh_token' || ctx.body?.grant_type === 'authorization_code'
            ? ctx.body.grant_type
            : 'other';
        const logger = requestLogger(ctx.request);
        const level = status >= HTTP_SERVER_ERROR ? 'error' : error ? 'warn' : 'info';
        logger[level](
          {
            event: 'oauth.token_exchange.completed',
            grantType,
            status,
            oauthError: error?.body?.error,
          },
          'OAuth token exchange completed',
        );
        return Promise.resolve();
      }),
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== PASSKEY_DELETE_PATH) {
          return;
        }
        const ownerSession = requireOwnerSession(await getAuthoritativeSessionFromCtx(ctx));
        const passkeyId = passkeyIdForDeletion(ctx.body);
        if (!passkeyId) {
          throw new APIError('BAD_REQUEST', { message: 'A passkey ID is required.' });
        }
        await consumePasskeyChangeApproval({
          ctx,
          ownerSession,
          change: { action: 'remove', id: passkeyId },
        });

        // A conditional delete makes the retained-credential invariant hold even when two
        // passkey removals reach this instance concurrently.
        const deleted = await database<{ id: string }[]>`
          delete from "auth_passkey"
          where "id" = ${passkeyId}
            and "userId" = ${ownerSession.user.id}
            and (
              select count(*)
              from "auth_passkey"
              where "userId" = ${ownerSession.user.id}
            ) > 1
          returning "id"
        `;
        if (deleted.length > 0) {
          return { status: true };
        }

        const remaining = await database<{ id: string }[]>`
          select "id"
          from "auth_passkey"
          where "id" = ${passkeyId} and "userId" = ${ownerSession.user.id}
        `;
        if (remaining.length > 0) {
          throw APIError.from('BAD_REQUEST', {
            code: 'last_passkey',
            message: 'Add another passkey before removing this one.',
          });
        }
        throw APIError.from('NOT_FOUND', {
          code: 'PASSKEY_NOT_FOUND',
          message: 'Passkey not found.',
        });
      }),
    },
    plugins: [
      jwt(),
      clientSessions(),
      passkeyChangeApproval(passkeys),
      passkey({
        rpID,
        rpName: PASSKEY_RELYING_PARTY_NAME,
        origin: trustedOrigins,
        authenticatorSelection: {
          residentKey: 'required',
          userVerification: 'required',
        },
        registration: {
          requireSession: false,
          resolveUser: async ({ ctx }) => {
            try {
              const owner = await ctx.context.internalAdapter.findUserById(OWNER_USER_ID);
              return ownerRegistrationUser({
                ownerExists: Boolean(owner) && !(await pendingClaim?.()),
              });
            } catch (error) {
              return ownerRegistrationApiError(error);
            }
          },
          afterVerification: async ({ ctx, verification, user, clientData }) => {
            try {
              if (user.id !== OWNER_USER_ID) {
                throw new OwnerRegistrationError('owner_registration_state_invalid');
              }

              const owner = await ctx.context.internalAdapter.findUserById(OWNER_USER_ID);
              const session = await getAuthoritativeSessionFromCtx(ctx);
              const action = authorizeOwnerPasskeyRegistration({
                ownerExists: Boolean(owner) && !(await pendingClaim?.()),
                sessionUserId: session?.user.id,
                userVerified: verification.registrationInfo?.userVerified === true,
              });

              if (action === 'create-owner') {
                requireSetupCode({ ownerSetupHash, request: ctx.request });
                if (owner) {
                  // The snapshot already owns its content through this synthetic identity.
                  return { userId: OWNER_USER_ID };
                }
                await ctx.context.internalAdapter.createUser(
                  {
                    id: OWNER_USER_ID,
                    name: OWNER_DISPLAY_NAME,
                    email: OWNER_SYNTHETIC_EMAIL,
                    emailVerified: true,
                  },
                  { method: 'passkey' },
                );
              } else {
                await consumePasskeyChangeApproval({
                  ctx,
                  ownerSession: requireOwnerSession(session),
                  change: {
                    action: 'add',
                    registrationChallenge: decodeClientDataJSON(clientData.response.clientDataJSON)
                      .challenge,
                    name: ctx.body?.name ?? '',
                  },
                });
              }

              return { userId: OWNER_USER_ID };
            } catch (error) {
              return ownerRegistrationApiError(error);
            }
          },
        },
        authentication: {
          afterVerification: ({ verification }) => {
            if (verification.authenticationInfo.userVerified !== true) {
              throw APIError.from('UNAUTHORIZED', {
                code: 'user_verification_required',
                message: 'Your authenticator must verify that it is you.',
              });
            }
          },
        },
      }),
      mcp({
        resource: mcpResource,
        extensions: [
          {
            claims: {
              accessToken: async ({ user, client, referenceId }) => {
                const authorizationId =
                  user &&
                  referenceId &&
                  (await getMcpAuthorizationId({
                    ownerId: user.id,
                    oauthClientId: client.clientId,
                    clientAuthorizationId: referenceId,
                  }));
                if (!authorizationId) {
                  throw new APIError('BAD_REQUEST', {
                    error: 'invalid_grant',
                    error_description: 'The MCP client authorization is missing or revoked.',
                  });
                }
                return { mcp_authorization_id: authorizationId };
              },
            },
          },
        ],
        loginPage: authPages.login,
        consentPage: authPages.consent,
        postLogin: {
          page: authPages.consent,
          shouldRedirect: async ({ user }) =>
            !(await getMcpAuthorizationId(await mcpAuthorizationRequest(user.id))),
          consentReferenceId: async ({ user }) => {
            const authorizationId = await getMcpAuthorizationId(
              await mcpAuthorizationRequest(user.id),
            );
            if (!authorizationId) {
              throw new APIError('FORBIDDEN', {
                error: 'access_denied',
                error_description: 'Approve and name this MCP client before granting access.',
              });
            }
            return authorizationId;
          },
        },
        scopes: [MCP_SCOPE, 'offline_access'],
        accessTokenExpiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
        // Rotation renews this finite provider window. Ten years preserves the product contract
        // for idle clients without introducing an unbounded, unrotated bearer credential.
        refreshTokenExpiresIn: REFRESH_TOKEN_LIFETIME_SECONDS,
        refreshTokenReuseInterval: REFRESH_TOKEN_RETRY_SECONDS,
        clientRegistrationDefaultScopes: [MCP_SCOPE, 'offline_access'],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
      cimd({
        fetchClientMetadataResource,
        metadataProfile: 'mcp-2026-07-28',
      }),
    ],
    advanced: {
      database: {
        generateId: () => Bun.randomUUIDv7(),
      },
    },
  } satisfies BetterAuthOptions;
}

export function createAuth(input: Parameters<typeof createAuthOptions>[0]) {
  return authSurface({ options: createAuthOptions(input) });
}

// Better Auth's MCP consent flow needs a session. Only the private local
// transport can supply it. Never register a local sign-in endpoint.
export async function localAuth(input: Parameters<typeof createAuthOptions>[0]) {
  const options = createAuthOptions(input);
  const auth = betterAuth(options);
  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(OWNER_USER_ID);
  const signature = await makeSignature(session.token, context.secret);
  return {
    auth: authSurface({ options, auth }),
    cookie:
      context.authCookies.sessionToken.name +
      '=' +
      encodeURIComponent(`${session.token}.${signature}`),
    close: () => context.internalAdapter.deleteSession(session.token),
  };
}

function authSurface({
  options,
  auth = betterAuth(options),
}: {
  options: ReturnType<typeof createAuthOptions>;
  auth?: ReturnType<typeof betterAuth<ReturnType<typeof createAuthOptions>>>;
}) {
  const mcpResource = mcpServerUrl({ baseUrl: new URL(options.baseURL) });

  return {
    passkeyOrigins: options.trustedOrigins,
    handler(request: Request) {
      return auth.handler(request);
    },
    async getSession({ headers }: { headers: Headers }) {
      return await auth.api.getSession({ headers });
    },
    protectMcpRequest({
      handler,
    }: {
      handler: (input: { request: Request; token: McpAccessToken }) => Promise<Response>;
    }) {
      return requireMcpAuth(auth, verifiedMcpRequestHandler({ handler, resource: mcpResource }), {
        resource: mcpResource,
        requiredScopes: [MCP_SCOPE],
        challengeScopes: [MCP_SCOPE, 'offline_access'],
      });
    },
  };
}

type VerifiedMcpRequestHandler = Parameters<typeof requireMcpAuth>[1];
type VerifiedMcpClaims = Parameters<VerifiedMcpRequestHandler>[1];

function stringClaim(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function mcpAccessToken({
  request,
  claims,
  resource,
}: {
  request: Request;
  claims: VerifiedMcpClaims;
  resource: string;
}): McpAccessToken | null {
  const ownerId = stringClaim(claims.sub);
  const oauthClientId = stringClaim(claims.client_id) ?? stringClaim(claims.azp);
  const clientAuthorizationId = stringClaim(claims.mcp_authorization_id);
  const expiresAt = typeof claims.exp === 'number' ? claims.exp : null;
  const scopes = stringClaim(claims.scope)?.split(' ') ?? [];
  const token = request.headers.get('authorization')?.replace(/^\S+\s+/, '') ?? '';
  return ownerId && oauthClientId && clientAuthorizationId && expiresAt && token
    ? {
        ownerId,
        oauthClientId,
        clientAuthorizationId,
        expiresAt,
        resource: new URL(resource),
        scopes,
        token,
      }
    : null;
}

function verifiedMcpRequestHandler({
  handler,
  resource,
}: {
  handler: (input: { request: Request; token: McpAccessToken }) => Promise<Response>;
  resource: string;
}): VerifiedMcpRequestHandler {
  return (...parameters) => {
    const [request, claims] = parameters;
    const token = mcpAccessToken({ request, claims, resource });
    if (!token) {
      return new Response(JSON.stringify({ error: 'invalid_token' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    return handler({ request, token });
  };
}

export type McpAccessToken = {
  ownerId: string;
  oauthClientId: string;
  clientAuthorizationId: string;
  expiresAt: number;
  resource: URL;
  scopes: string[];
  token: string;
};

export type Auth = ReturnType<typeof createAuth>;

export const SESSION_SECURITY_SCHEME = 'betterAuthSession';

export const sessionSecuritySchemes = {
  [SESSION_SECURITY_SCHEME]: {
    type: 'apiKey',
    in: 'cookie',
    // better-auth's default cookie name. The docs page sends whatever is named here, so a
    // renamed cookie has to be renamed here too or "Authorize" silently authorizes nothing.
    name: 'better-auth.session_token',
    description: 'Session cookie set by signing in.',
  },
} satisfies Record<string, OpenAPIV3.SecuritySchemeObject>;
