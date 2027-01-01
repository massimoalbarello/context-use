import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionQueryOptions } from '../../queries/session';
import { authClient } from '../auth';
import { clientNameHeaders } from '../client-name';
import { passkeyErrorMessage } from '../passkey-error';

export function useSignUp(): UseMutationResult<
  void,
  Error,
  { clientName: string; setupCode?: string }
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ clientName, setupCode }) => {
      const { error } = await authClient.passkey.addPasskey({
        createSession: true,
        name: 'Primary passkey',
        fetchOptions: {
          headers: {
            ...clientNameHeaders(clientName),
            ...(setupCode ? { 'x-context-setup-code': setupCode } : {}),
          },
        },
      });
      if (error) {
        throw new Error(passkeyErrorMessage({ error, fallback: 'Could not create your passkey.' }));
      }
    },
    onSuccess: async () => {
      queryClient.clear();
      await queryClient.fetchQuery(sessionQueryOptions);
    },
  });
}
