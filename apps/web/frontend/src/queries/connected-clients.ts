import { queryOptions } from '@tanstack/react-query';
import { authClient } from '../lib/auth';

export const clientsQuery = queryOptions({
  queryKey: ['connected-clients'],
  queryFn: async () => {
    const { data, error } = await authClient.listSessions();
    if (error) {
      throw new Error('Unable to load sessions.');
    }
    return data;
  },
});

export async function disconnect(token: string) {
  const { error } = await authClient.revokeSession({ token });
  if (error) {
    throw new Error('Unable to disconnect this client.');
  }
}

export async function authorizeDesktop(input: { challenge: string; state: string }) {
  const { data, error } = await authClient.$fetch<{ electron_authorization_code: string }>(
    '/electron/transfer-user',
    {
      method: 'POST',
      query: { client_id: 'electron', code_challenge: input.challenge, state: input.state },
      body: {},
    },
  );
  if (error || !data?.electron_authorization_code) {
    throw new Error('Unable to issue a code. Start again in the desktop app.');
  }
  return data.electron_authorization_code;
}
