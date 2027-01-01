import {
  CollectionKey,
  type CollectionQuery,
  CollectionQuerySchema,
} from '@context-use/context-use/client';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useSearch } from '@tanstack/react-router';
import { useNarrowWorkspace } from '../../lib/hooks/use-narrow-workspace';
import { collectionQueryOptions } from '../../queries/collections';
import { ResourceNavigation } from '../knowledge/resource-navigation';
import { PreviewPanelShell } from '../knowledge/resource-preview-panel';
import { CollectionTable } from './collection-table';
import { CollectionHeading } from './collection-view';

const previewSearch = CollectionQuerySchema.extend({ preview: CollectionKey });
export function collectionPreviewSearch(
  search: Record<string, unknown>,
): CollectionQuery & { preview?: string } {
  return previewSearch.safeParse(search).data ?? { preview: undefined };
}

export function CollectionPreview({
  id,
  from,
  onClose,
}: {
  id: string;
  from: '/app/collections/' | '/app/agent';
  onClose: () => void;
}) {
  const search = useSearch({ from });
  const q = 'q' in search ? search.q : undefined;
  const navigate = useNavigate({ from });
  const narrow = useNarrowWorkspace();
  const query = CollectionQuerySchema.parse(search);
  const collection = useQuery(collectionQueryOptions(id));
  const fullPage = {
    to: '/app/collections/$id',
    params: { id },
    search: { ...query, q },
  } as const;
  if (narrow) {
    return <Navigate {...fullPage} replace />;
  }
  return (
    <PreviewPanelShell
      label="Collection"
      onClose={onClose}
      onExpand={() => void navigate(fullPage)}
    >
      {collection.data && (
        <CollectionHeading description={collection.data.description} className="mb-4 text-sm">
          <h2 className="break-words font-semibold text-2xl">{collection.data.title}</h2>
        </CollectionHeading>
      )}
      <ResourceNavigation
        value={{
          onSelect: ({ kind, readableId }) =>
            void navigate({
              ...fullPage,
              search: { ...fullPage.search, resource: kind, resourceId: readableId },
            }),
        }}
      >
        <CollectionTable
          id={id}
          collection={collection}
          query={query}
          onChange={(next) =>
            void navigate({
              search: { ...next, q, preview: id },
              replace: true,
              resetScroll: false,
            })
          }
        />
      </ResourceNavigation>
    </PreviewPanelShell>
  );
}
