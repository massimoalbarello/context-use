import { queryOptions } from '@tanstack/react-query';
import { authClient } from '../lib/auth';
import { approveClientChange } from './passkeys';

export type ConnectedClient = NonNullable<
  Awaited<ReturnType<typeof authClient.clients.list>>['data']
>[number];

export const clientsQuery = queryOptions({
  queryKey: ['connected-clients'],
  retry: false,
  queryFn: async () => {
    const { data, error } = await authClient.clients.list();
    if (error) {
      throw error;
    }
    return data;
  },
});

export async function renameClient(input: { id: string; name: string }) {
  const headers = await approveClientChange({ action: 'rename', ...input });
  const { error } = await authClient.clients.rename(input, { headers });
  if (error) {
    throw new Error('Unable to rename this client. Try again.');
  }
}

export async function disconnect(id: string) {
  const headers = await approveClientChange({ action: 'disconnect', id });
  const { error } = await authClient.clients.disconnect({ id }, { headers });
  if (error) {
    throw new Error('Unable to disconnect this client. Try again.');
  }
}

export async function authorizeClient(input: { challenge: string; state: string }) {
  const headers = await approveClientChange({ action: 'connect', ...input });
  const { data, error } = await authClient.electron.transferUser({
    fetchOptions: {
      method: 'POST',
      headers,
      query: { client_id: 'electron', code_challenge: input.challenge, state: input.state },
    },
  });
  if (error || !data?.electron_authorization_code) {
    throw new Error('Unable to issue a code. Start again in the client.');
  }
  return data.electron_authorization_code;
}
