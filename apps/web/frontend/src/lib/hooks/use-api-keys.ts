import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiKeysQueryKey, createApiKey, revokeApiKey, rotateApiKey } from '../../queries/api-keys';

export function useCreateApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createApiKey,
    gcTime: 0,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: apiKeysQueryKey }),
  });
}

export function useRotateApiKey() {
  return useMutation({ mutationFn: rotateApiKey, gcTime: 0 });
}

export function useRevokeApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeApiKey,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: apiKeysQueryKey }),
  });
}
