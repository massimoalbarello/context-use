import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Account } from './client.ts';

export const issuer = 'https://auth.openai.com';
export const resource = 'https://api.openai.com/v1';
const dynamicClient = 'dynamic_agent_client';
const planScope = 'chatgpt.tokens.use.direct';
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
  id_token: z.string().optional(),
});
const tokenBytes = 32;
const exchangeTimeout = 20000;
const random = () => randomBytes(tokenBytes).toString('base64url');

export function authorization({
  hostId,
  redirect,
  account,
}: {
  hostId: string;
  redirect: string;
  account?: Pick<Account, 'clientId'>;
}) {
  const state = random();
  const nonce = random();
  const verifier = random();
  const url = new URL('/api/accounts/authorize', issuer);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: account?.clientId ?? dynamicClient,
    ext_agent_host_id: hostId,
    ...(account ? {} : { agent_name_hint: 'Context Use' }),
    redirect_uri: redirect,
    resource,
    scope: `openid profile email offline_access resource.invoke ${planScope}`,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();
  return {
    url: url.href,
    state,
    nonce,
    grant(query: URLSearchParams) {
      const code = query.get('code');
      const clientId = query.get('client_id') ?? account?.clientId;
      if (
        query.get('state') !== state ||
        query.has('error') ||
        !code ||
        !clientId ||
        clientId === dynamicClient ||
        (account && account.clientId !== clientId) ||
        (query.has('iss') && query.get('iss') !== issuer)
      ) {
        return null;
      }
      return {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: redirect,
        client_id: clientId,
      };
    },
  };
}

export class ReconnectRequired extends Error {}

const unusableRefresh = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
]);

async function checkRefreshError(response: Response) {
  const data = await response.json().catch(() => null);
  const code = typeof data?.error === 'string' ? data.error : (data?.error?.code ?? data?.code);
  if (unusableRefresh.has(code)) {
    throw new ReconnectRequired();
  }
}

export async function exchange(fields: Record<string, string>) {
  const response = await fetch(`${issuer}/api/accounts/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...fields, resource }),
    redirect: 'error',
    signal: AbortSignal.timeout(exchangeTimeout),
  });
  if (!response.ok) {
    const badRequest = 400;
    const unauthorized = 401;
    if (
      fields.grant_type === 'refresh_token' &&
      [badRequest, unauthorized].includes(response.status)
    ) {
      await checkRefreshError(response);
    }
    throw new Error('Token exchange failed');
  }
  const tokens = tokenSchema.parse(await response.json());
  if (!tokens.scope.split(/\s+/).includes(planScope)) {
    throw new PlanPermissionError();
  }
  return tokens;
}

export class PlanPermissionError extends Error {}

export const signInLifetime = 300_000;
export const callbackPath = '/agent/callback';

export async function redeem({
  attempt,
  query,
}: {
  attempt: ReturnType<typeof authorization>;
  query: URLSearchParams;
}) {
  const grant = attempt.grant(query);
  if (!grant) {
    throw new Error('Invalid callback');
  }
  return { clientId: grant.client_id, tokens: await exchange(grant) };
}
