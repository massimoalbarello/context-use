import { useMutation, useQueryClient } from '@tanstack/react-query';
import { assetsQueryKey } from '../../queries/assets';
import { collectionMembersQueryKey } from '../../queries/collections';
import {
  entitiesQueryKey,
  type RemoveEntityImageVariables,
  removeEntityImage,
  type SetEntityImageVariables,
  setEntityImage,
} from '../../queries/entities';
import { facesQueryKey } from '../../queries/faces';
import { historyQueryKey } from '../../queries/history';
import { knowledgeSuggestionsQueryKey } from '../../queries/knowledge-suggestions';
import { pagesQueryKey } from '../../queries/pages';
import { profileQueryKey } from '../../queries/profile';

function useEntityImageMutation<TVariables>({
  mutationFn,
}: {
  mutationFn: (variables: TVariables) => Promise<void>;
}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: historyQueryKey }),
        queryClient.invalidateQueries({ queryKey: facesQueryKey }),
        queryClient.invalidateQueries({ queryKey: entitiesQueryKey }),
        queryClient.invalidateQueries({ queryKey: collectionMembersQueryKey }),
        queryClient.invalidateQueries({ queryKey: pagesQueryKey }),
        queryClient.invalidateQueries({ queryKey: assetsQueryKey }),
        queryClient.invalidateQueries({ queryKey: knowledgeSuggestionsQueryKey }),
        queryClient.invalidateQueries({ queryKey: profileQueryKey }),
      ]);
    },
  });
}

export function useSetEntityImage() {
  return useEntityImageMutation<SetEntityImageVariables>({ mutationFn: setEntityImage });
}

export function useRemoveEntityImage() {
  return useEntityImageMutation<RemoveEntityImageVariables>({ mutationFn: removeEntityImage });
}
