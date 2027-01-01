import { queryOptions } from '@tanstack/react-query';
import { api } from '../lib/api';
import { apiErrorMessage } from '../lib/api-error';

const apiKeys = api.api['api-keys'];

export type ApiKeyList = NonNullable<Awaited<ReturnType<typeof apiKeys.get>>['data']>;
export type ApiSync = ApiKeyList['items'][number];

export const apiKeysQueryKey = ['api-keys'] as const;

export const apiKeysQueryOptions = queryOptions({
  queryKey: apiKeysQueryKey,
  queryFn: async () => {
    const { data, error } = await apiKeys.get();
    if (error) {
      throw new Error(apiErrorMessage(error));
    }
    return data;
  },
});

export async function createApiKey(input: Pick<ApiSync, 'name' | 'syncKind'>) {
  const { data, error } = await apiKeys.post({ ...input, changeMessage: 'Created an API key' });
  if (error) {
    throw new Error(apiErrorMessage(error));
  }
  return data;
}

export async function rotateApiKey(input: { keyReadableId: string }) {
  const { data, error } = await apiKeys(input).rotate.post({
    changeMessage: 'Replaced a sync API key',
  });
  if (error) {
    throw new Error(apiErrorMessage(error));
  }
  return data;
}

export async function revokeApiKey(input: { keyReadableId: string }): Promise<void> {
  const { error } = await apiKeys({ keyReadableId: input.keyReadableId }).revoke.put({
    changeMessage: 'Revoked an API key',
  });
  if (error) {
    throw new Error(apiErrorMessage(error));
  }
}
