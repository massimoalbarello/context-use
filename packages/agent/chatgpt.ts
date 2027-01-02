import { createOpenAI } from '@ai-sdk/openai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import type { Account } from './client.ts';
import { exchange, issuer, ReconnectRequired, type redeem, resource } from './oauth.ts';

const revokeTimeout = 8000;
const second = 1000;
const sessionSchema = z.object({
  clientId: z.string(),
  subject: z.string(),
  label: z.string().optional(),
  access: z.string(),
  refresh: z.string(),
  expires: z.number(),
});
type Session = z.infer<typeof sessionSchema>;
type Access = Pick<Session, 'subject' | 'clientId' | 'expires' | 'access'> & { slug?: string };
const minute = 60_000;
export const chatGPTIdentity = { id: 'chatgpt', name: 'ChatGPT' } as const;

export type Vault = {
  get(): Promise<string | null>;
  set(value: string): Promise<void>;
  delete(): Promise<void>;
};

export function keychain(keychainId: string): Vault {
  const key = {
    service: 'com.context-use.desktop.agent',
    name: `${keychainId}:${chatGPTIdentity.id}`,
  };
  return {
    get: () => Bun.secrets.get(key),
    set: (value) => Bun.secrets.set({ ...key, value }),
    delete: async () => {
      await Bun.secrets.delete(key);
    },
  };
}
export function chatGPT(vault: Vault) {
  const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer));
  let cached: Access | undefined;
  function invalidateAccess() {
    cached = undefined;
  }
  function remember({ clientId, subject, expires, access }: Session): Access {
    cached = { clientId, subject, expires, access };
    return cached;
  }
  async function load() {
    invalidateAccess();
    const saved = await vault.get();
    return saved ? sessionSchema.parse(JSON.parse(saved)) : null;
  }
  async function save({
    tokens,
    clientId,
    subject,
    label,
  }: {
    tokens: Awaited<ReturnType<typeof exchange>>;
    clientId: string;
    subject: string;
    label?: string;
  }) {
    const session: Session = {
      clientId,
      subject,
      label,
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      expires: Date.now() + tokens.expires_in * second,
    };
    await vault.set(JSON.stringify(session));
    return remember(session);
  }
  async function accessFor(account: Account) {
    const matches = (session: Access) =>
      session.clientId === account.clientId && session.subject === account.subject;
    const minimumExpiry = Date.now() + minute;
    if (cached && matches(cached) && cached.expires > minimumExpiry) {
      return cached;
    }
    const session = await load();
    if (!session || !matches(session)) {
      throw new ReconnectRequired();
    }
    if (session.expires > minimumExpiry) {
      return remember(session);
    }
    const tokens = await exchange({
      grant_type: 'refresh_token',
      client_id: session.clientId,
      refresh_token: session.refresh,
    }).catch(async (error: unknown) => {
      if (error instanceof ReconnectRequired) {
        await vault.delete();
      }
      throw error;
    });
    return save({ tokens, ...session });
  }
  return {
    identity: chatGPTIdentity,
    invalidateAccess,
    async current(): Promise<Account | undefined> {
      const session = await load();
      if (!session) {
        return;
      }
      remember(session);
      return {
        provider: chatGPTIdentity.id,
        clientId: session.clientId,
        subject: session.subject,
        label: session.label ?? chatGPTIdentity.name,
      };
    },
    async connect({
      clientId,
      tokens,
      nonce,
      expected,
    }: Awaited<ReturnType<typeof redeem>> & { nonce: string; expected?: Account }) {
      const { payload } = await jwtVerify(tokens.id_token ?? '', keys, {
        issuer,
        audience: clientId,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      });
      if (
        !payload.sub ||
        payload.nonce !== nonce ||
        (expected && (expected.subject !== payload.sub || expected.clientId !== clientId))
      ) {
        throw new Error('Invalid identity');
      }
      const account = {
        provider: chatGPTIdentity.id,
        clientId,
        subject: payload.sub,
        label: typeof payload.email === 'string' ? payload.email : chatGPTIdentity.name,
      };
      await save({ tokens, ...account });
      return account;
    },
    async disconnect() {
      const session = await load();
      if (!session) {
        return true;
      }
      await vault.delete();
      try {
        const result = await fetch(`${issuer}/api/accounts/oauth/revoke`, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(revokeTimeout),
          body: new URLSearchParams({
            client_id: session.clientId,
            token: session.refresh,
            token_type_hint: 'refresh_token',
          }),
        });
        return result.ok;
      } catch {
        return false;
      }
    },
    async model({ account, signal }: { account: Account; signal: AbortSignal }) {
      const session = await accessFor(account);
      session.slug ??= await discoverModel({ access: session.access, signal });
      return chatGPTModel({ access: session.access, slug: session.slug });
    },
  };
}

async function discoverModel({ access, signal }: { access: string; signal: AbortSignal }) {
  const response = await fetch(`${resource}/models`, {
    headers: { authorization: `Bearer ${access}` },
    redirect: 'error',
    signal,
  });
  if (!response.ok) {
    throw new Error('Model discovery failed');
  }
  const catalog = z
    .object({ models: z.array(z.object({ slug: z.string(), visibility: z.string() })) })
    .parse(await response.json());
  const model = catalog.models.find((m) => m.visibility === 'list');
  if (!model) {
    throw new Error('No models');
  }
  return model.slug;
}

export function chatGPTModel({
  access,
  slug,
  transport,
}: {
  access: string;
  slug: string;
  transport?: typeof fetch;
}) {
  const openai = createOpenAI({ apiKey: access, baseURL: resource, fetch: transport });
  return {
    model: openai.responses(slug),
    providerOptions: {
      openai: { store: false, systemMessageMode: 'developer', parallelToolCalls: false },
    },
    toolOptions: {
      openai: {
        namespace: {
          name: 'context_use',
          description: 'Tools for the current Context Use workspace.',
        },
      },
    },
  };
}
