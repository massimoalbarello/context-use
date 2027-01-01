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
  let selected: (Pick<Session, 'subject' | 'clientId' | 'expires'> & { slug: string }) | undefined;
  function invalidateModel() {
    selected = undefined;
  }
  async function load() {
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
    invalidateModel();
    const session: Session = {
      clientId,
      subject,
      label,
      access: tokens.access_token,
      refresh: tokens.refresh_token,
      expires: Date.now() + tokens.expires_in * second,
    };
    await vault.set(JSON.stringify(session));
    return session;
  }
  return {
    identity: chatGPTIdentity,
    invalidateModel,
    async current(): Promise<Account | undefined> {
      const session = await load();
      if (!session) {
        return;
      }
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
      invalidateModel();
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
      let session = await load();
      if (
        !session ||
        session.clientId !== account.clientId ||
        session.subject !== account.subject
      ) {
        throw new ReconnectRequired();
      }
      if (session.expires < Date.now() + minute) {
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
        session = await save({ tokens, ...session });
      }
      const { clientId, subject, expires, access } = session;
      if (
        !selected ||
        selected.clientId !== clientId ||
        selected.subject !== subject ||
        selected.expires !== expires
      ) {
        const slug = await discoverModel({ access, signal });
        selected = { clientId, subject, expires, slug };
      }
      return chatGPTModel({ access, slug: selected.slug });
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
