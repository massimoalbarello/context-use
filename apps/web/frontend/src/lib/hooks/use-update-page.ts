import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { assetDetailsQueryKey, assetPreviewsQueryKey } from '../../queries/assets';
import { collectionsQueryKey } from '../../queries/collections';
import { entitiesQueryKey } from '../../queries/entities';
import { historyQueryKey } from '../../queries/history';
import { knowledgeSuggestionsQueryKey } from '../../queries/knowledge-suggestions';
import { pagesQueryKey, type UpdatePageVariables, updatePage } from '../../queries/pages';
import { recordDetailsQueryKey } from '../../queries/records';

export function useUpdatePage(): UseMutationResult<void, Error, UpdatePageVariables> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updatePage,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: historyQueryKey }),
        queryClient.invalidateQueries({ queryKey: collectionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: pagesQueryKey }),
        queryClient.invalidateQueries({ queryKey: recordDetailsQueryKey }),
        queryClient.invalidateQueries({ queryKey: knowledgeSuggestionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: entitiesQueryKey }),
        queryClient.invalidateQueries({ queryKey: assetDetailsQueryKey }),
        queryClient.invalidateQueries({ queryKey: assetPreviewsQueryKey }),
      ]);
    },
  });
}
