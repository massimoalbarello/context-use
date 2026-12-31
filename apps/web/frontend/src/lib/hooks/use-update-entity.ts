import { type UseMutationResult, useMutation, useQueryClient } from '@tanstack/react-query';
import { collectionsQueryKey } from '../../queries/collections';
import { entitiesQueryKey, type UpdateEntityVariables, updateEntity } from '../../queries/entities';
import { facesQueryKey } from '../../queries/faces';
import { historyQueryKey } from '../../queries/history';
import { knowledgeSuggestionsQueryKey } from '../../queries/knowledge-suggestions';
import { pagesQueryKey } from '../../queries/pages';
import { profileQueryKey } from '../../queries/profile';

export function useUpdateEntity(): UseMutationResult<void, Error, UpdateEntityVariables> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateEntity,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: historyQueryKey }),
        queryClient.invalidateQueries({ queryKey: facesQueryKey }),
        queryClient.invalidateQueries({ queryKey: entitiesQueryKey }),
        queryClient.invalidateQueries({ queryKey: collectionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: knowledgeSuggestionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: pagesQueryKey }),
        queryClient.invalidateQueries({ queryKey: profileQueryKey }),
      ]);
    },
  });
}
