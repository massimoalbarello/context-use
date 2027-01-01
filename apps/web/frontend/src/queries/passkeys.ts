import type { PasskeyChange } from '@context-use/context-use/client';
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { queryOptions } from '@tanstack/react-query';
import { api } from '../lib/api';
import { apiErrorMessage } from '../lib/api-error';
import { authClient } from '../lib/auth';
import { passkeyErrorMessage } from '../lib/passkey-error';

export const userPasskeysQueryKey = ['user-passkeys'] as const;

export const passkeyOriginsQueryOptions = queryOptions({
  queryKey: ['passkey-origins'],
  queryFn: async () => {
    const { data, error } = await api['.well-known'].webauthn.get();
    if (error) {
      throw new Error(apiErrorMessage(error));
    }
    return data;
  },
});

export const userPasskeysQueryOptions = queryOptions({
  queryKey: userPasskeysQueryKey,
  queryFn: async () => {
    const { data, error } = await authClient.passkey.listUserPasskeys();
    if (error) {
      throw new Error(passkeyErrorMessage({ error, fallback: 'Could not load your passkeys.' }));
    }
    return data ?? [];
  },
});

function passkeyResult<T>(result: {
  data: T | null;
  error: { code?: string; message?: string } | null;
}): T {
  if (result.data === null) {
    throw new Error(
      passkeyErrorMessage({
        error: result.error ?? {},
        fallback: 'Could not complete the passkey request.',
      }),
    );
  }
  return result.data;
}

function ceremonyError(error: unknown): never {
  throw new Error(
    passkeyErrorMessage({
      error: error instanceof Error ? error : {},
      fallback: 'Passkey verification did not finish. Try again.',
    }),
  );
}

async function approvePasskeyChange(change: PasskeyChange) {
  const options = passkeyResult(await authClient.passkey.beginChange(change));
  return verifyChange(options);
}

export async function approveClientChange(
  change: Parameters<typeof authClient.clients.beginChange>[0],
) {
  const result = passkeyResult(await authClient.clients.beginChange(change));
  if ('token' in result) {
    return { 'x-passkey-approval': result.token };
  }
  return verifyChange(result.options);
}

async function verifyChange(options: Parameters<typeof startAuthentication>[0]['optionsJSON']) {
  const assertion = await startAuthentication({ optionsJSON: options }).catch(ceremonyError);
  const { token } = passkeyResult(
    await authClient.passkey.approveChange({ challenge: options.challenge, assertion }),
  );
  return { 'x-passkey-approval': token };
}

export async function addPasskey(name: string): Promise<void> {
  const options = passkeyResult(
    await authClient.passkey.generateRegisterOptions({ query: { name } }),
  );
  const headers = await approvePasskeyChange({
    action: 'add',
    registrationChallenge: options.challenge,
    name,
  });
  const response = await startRegistration({ optionsJSON: options }).catch(ceremonyError);
  passkeyResult(await authClient.passkey.verifyRegistration({ response, name }, { headers }));
}

export async function updatePasskey(input: { id: string; name: string }): Promise<void> {
  const { error } = await authClient.passkey.updatePasskey(input);
  if (error) {
    throw new Error(passkeyErrorMessage({ error, fallback: 'Could not rename this passkey.' }));
  }
}

export async function deletePasskey(id: string): Promise<void> {
  const headers = await approvePasskeyChange({ action: 'remove', id });
  const { error } = await authClient.passkey.deletePasskey({ id }, { headers });
  if (error) {
    throw new Error(passkeyErrorMessage({ error, fallback: 'Could not remove this passkey.' }));
  }
}
