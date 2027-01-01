import type { chatGPT } from './chatgpt.ts';
import type { Account, openClient } from './client.ts';
import {
  authorization,
  callbackPath,
  PlanPermissionError,
  redeem,
  signInLifetime,
} from './oauth.ts';

export type AgentConnection = {
  client: Awaited<ReturnType<typeof openClient>>;
  provider: ReturnType<typeof chatGPT>;
};

export async function agentSession({
  client,
  provider,
  origin,
  open,
  finish,
}: AgentConnection & {
  origin: string;
  open: (url: string) => void;
  finish: () => void;
}) {
  const accounts = () => client.accounts(provider.identity.id);
  let account = await provider.current();
  let connectionId: string = crypto.randomUUID();
  let status: string | undefined;
  let error: string | undefined;
  let login:
    | { expected?: Account; attempt: ReturnType<typeof authorization>; deadline: number }
    | undefined;

  function select(next?: Account) {
    account = next;
    // Reject drafts from a different account or an earlier sign-in.
    connectionId = crypto.randomUUID();
  }
  function stop() {
    if (login) {
      login = undefined;
      status = undefined;
    }
  }
  function expire() {
    if (login && login.deadline <= Date.now()) {
      stop();
      error = 'Sign-in expired. Try again.';
      finish();
    }
  }
  return {
    get account() {
      return account;
    },
    get connectionId() {
      return connectionId;
    },
    get status() {
      return status;
    },
    get error() {
      return error;
    },
    clearError() {
      error = undefined;
    },
    accounts: () =>
      Array.from(accounts().entries(), ([registration, { label }]) => ({ registration, label })),
    expire,
    stop,
    reconnect() {
      select();
      error = 'Sign in again to reconnect your ChatGPT subscription.';
    },
    connect(index?: number) {
      const expected = index === undefined ? undefined : accounts()[index];
      if (account || (index !== undefined && !expected)) {
        return false;
      }
      const attempt = authorization({
        hostId: `urn:uuid:${client.hostId}`,
        account: expected,
        redirect: origin + callbackPath,
      });
      login = { attempt, expected, deadline: Date.now() + signInLifetime };
      error = undefined;
      status = 'Continue in your browser…';
      open(attempt.url);
      return true;
    },
    async callback(url: URL) {
      expire();
      if (!login || url.searchParams.get('state') !== login.attempt.state) {
        return new Response('Invalid or expired request.', { status: 400 });
      }
      const { expected, attempt } = login;
      login = undefined;
      status = 'Connecting…';
      try {
        const connected = await provider.connect({
          ...(await redeem({ attempt, query: url.searchParams })),
          nonce: attempt.nonce,
          expected,
        });
        client.save(connected);
        select(connected);
        return new Response('Connected. Return to Context Use.');
      } catch (cause) {
        error =
          cause instanceof PlanPermissionError
            ? 'Allow access to your ChatGPT subscription to use Agent.'
            : 'Connection failed or was declined. Try again.';
        return new Response('Could not connect. Return to Context Use.', { status: 400 });
      } finally {
        status = undefined;
        finish();
      }
    },
    async disconnect() {
      status = 'Disconnecting…';
      try {
        const revoked = await provider.disconnect();
        select();
        error = revoked ? undefined : 'Disconnected. Review access in ChatGPT settings.';
      } catch {
        error = 'Couldn’t remove the subscription from Keychain. Try disconnecting again.';
      } finally {
        status = undefined;
      }
      return true;
    },
  };
}
