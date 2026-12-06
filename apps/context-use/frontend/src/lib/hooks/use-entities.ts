import type {
  EntityTypeFilter,
  PublicationVisibility,
  ResourceStatus,
} from '@context-use/context-use/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { entitiesQueryOptions } from '../../queries/entities';

export function useEntities({
  enabled = true,
  query,
  entityType,
  status,
  visibility,
}: {
  enabled?: boolean;
  query?: string;
  entityType?: EntityTypeFilter;
  status?: ResourceStatus;
  visibility?: PublicationVisibility;
} = {}) {
  const result = useInfiniteQuery({
    ...entitiesQueryOptions({ query, entityType, status, visibility }),
    enabled,
  });

  return {
    ...result,
    entities: result.data?.pages.flatMap((page) => page.items) ?? [],
    total: result.data?.pages[0]?.total ?? 0,
  };
}
