import type { CollectionProperty } from '@context-use/context-use/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { assetDetailsQueryKey, assetPreviewsQueryKey } from '../../queries/assets';
import {
  collectionListsQueryKey,
  collectionQueryOptions,
  reorderCollection,
} from '../../queries/collections';
import { entityDetailsQueryKey, entityPreviewsQueryKey } from '../../queries/entities';
import { historyQueryKey } from '../../queries/history';
import { pageDetailsQueryKey, pagePreviewsQueryKey } from '../../queries/pages';
import { recordDetailsQueryKey } from '../../queries/records';

export function useReorderCollection(collectionReadableId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = collectionQueryOptions(collectionReadableId);
  return useMutation({
    mutationKey: [...queryKey, 'order'],
    mutationFn: (fields: CollectionProperty[]) =>
      reorderCollection({ collectionReadableId, fields }),
    onSuccess: async (saved) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, saved);
      // Resource details and previews embed the schema. Member pages only store keyed values.
      for (const key of [
        collectionListsQueryKey,
        historyQueryKey,
        assetDetailsQueryKey,
        assetPreviewsQueryKey,
        entityDetailsQueryKey,
        entityPreviewsQueryKey,
        pageDetailsQueryKey,
        pagePreviewsQueryKey,
        recordDetailsQueryKey,
      ]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
}
