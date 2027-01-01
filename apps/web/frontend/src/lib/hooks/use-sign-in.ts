import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { sessionQueryOptions } from '../../queries/session';
import { authClient } from '../auth';
import { clientNameHeaders } from '../client-name';
import { passkeyErrorMessage } from '../passkey-error';

export function useSignIn(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (name) => {
      const { error } = await authClient.signIn.passkey({
        fetchOptions: { headers: clientNameHeaders(name) },
      });
      if (error) {
        throw new Error(
          passkeyErrorMessage({ error, fallback: 'Could not sign in with your passkey.' }),
        );
      }
    },
    onSuccess: async () => {
      queryClient.clear();
      await queryClient.fetchQuery(sessionQueryOptions);
    },
  });
}
