import type { CollectionProperty, CollectionQuery } from '@context-use/context-use/client';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../lib/api';
import { apiErrorMessage } from '../lib/api-error';
import { searchHypermedia } from './hypermedia-search';

export const collectionsQueryKey = ['collections'] as const;
export const collectionMembersQueryKey = [...collectionsQueryKey, 'members'] as const;
export const collectionListsQueryKey = [...collectionsQueryKey, 'list'] as const;

export function collectionsQueryOptions(query?: string) {
  const search = query?.trim() || undefined;
  return infiniteQueryOptions({
    queryKey: [...collectionListsQueryKey, search],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      if (search) {
        const result = await searchHypermedia({
          query: search,
          resourceTypes: 'collection',
          signal,
        });
        return {
          items: result.results.flatMap((hit) =>
            hit.resourceType === 'collection' ? [hit.collection] : [],
          ),
          total: result.totalMatches,
          nextOffset: null,
        };
      }
      const { data, error } = await api.api.collections.get({
        query: { offset: pageParam },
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
