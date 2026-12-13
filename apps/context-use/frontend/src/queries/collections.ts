import type {
  CollectionProperty,
  CollectionQuery,
  MemberType,
} from '@context-use/context-use/client';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../lib/api';
import { apiErrorMessage } from '../lib/api-error';

export const collectionsQueryKey = ['collections'] as const;
export const collectionMembersQueryKey = [...collectionsQueryKey, 'members'] as const;
export const collectionListsQueryKey = [...collectionsQueryKey, 'list'] as const;

export function collectionsQueryOptions(filters: { search?: string; memberType?: MemberType }) {
  return infiniteQueryOptions({
    queryKey: [...collectionListsQueryKey, filters],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await api.api.collections.get({
        query: { ...filters, offset: pageParam },
        fetch: { signal },
      });
      if (error) {
        throw new Error(apiErrorMessage(error));
      }
      return data;
    },
    getNextPageParam: (batch) => batch.nextOffset,
  });
}

export function collectionQueryOptions(collectionReadableId: string) {
  return queryOptions({
    queryKey: [...collectionsQueryKey, 'detail', collectionReadableId],
    queryFn: async ({ signal }) => {
      const { data, error } = await api.api
        .collections({ collectionReadableId })
        .get({ fetch: { signal } });
      if (error) {
        throw new Error(apiErrorMessage(error));
      }
      return data;
    },
  });
}

export async function reorderCollection({
  collectionReadableId,
  fields,
}: {
  collectionReadableId: string;
  fields: CollectionProperty[];
}) {
  const { data, error } = await api.api.collections({ collectionReadableId }).put({
    propertyOrder: fields.map((field) => field.key),
    changeMessage: 'Reordered collection columns',
  });
  if (error) {
    throw new Error(apiErrorMessage(error));
  }
  return data;
}

export function membersQueryOptions({
  collectionReadableId,
  query,
}: {
  collectionReadableId: string;
  query: CollectionQuery;
}) {
  return infiniteQueryOptions({
    queryKey: [...collectionMembersQueryKey, collectionReadableId, query],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await api.api
        .collections({ collectionReadableId })
        .query.post({ ...query, offset: pageParam }, { fetch: { signal } });
      if (error) {
        throw new Error(apiErrorMessage(error));
      }
      return data;
    },
    getNextPageParam: (batch) => batch.nextOffset,
  });
}
