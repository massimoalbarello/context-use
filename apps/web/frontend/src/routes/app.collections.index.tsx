import {
  CollectionKey,
  type CollectionQuery,
  CollectionQuerySchema,
  MAX_COLLECTION_TITLE_LENGTH,
} from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, Navigate } from '@tanstack/react-router';
import { Table2 } from 'lucide-react';
import { useRef } from 'react';
import { CollectionTable } from '../components/collections/collection-table';
import { CollectionHeading } from '../components/collections/collection-view';
import {
  CollectionListArea,
  CollectionToolbar,
} from '../components/knowledge/collection-workspace';
import { KeywordFilter } from '../components/knowledge/keyword-filter';
import {
  ResourceList,
  ResourceListEmpty,
  resourceCardVariants,
} from '../components/knowledge/resource-list';
import { previewLinkProps, ResourceNavigation } from '../components/knowledge/resource-navigation';
import { PreviewPanelShell } from '../components/knowledge/resource-preview-panel';
import { useNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { collectionQueryOptions, collectionsQueryOptions } from '../queries/collections';

const previewSearch = CollectionQuerySchema.extend({ preview: CollectionKey });

export const Route = createFileRoute('/app/collections/')({
  validateSearch: (search: Record<string, unknown>): CollectionQuery & { preview?: string } =>
    previewSearch.safeParse(search).data ?? { preview: undefined },
  component: Collections,
});

function CollectionPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const narrow = useNarrowWorkspace();
  const query = CollectionQuerySchema.parse(search);
  const collection = useQuery(collectionQueryOptions(id));
  const fullPage = {
    to: '/app/collections/$id',
    params: { id },
    search: { ...query, q: search.q },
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
              search: { ...next, q: search.q, preview: id },
              replace: true,
              resetScroll: false,
            })
          }
        />
      </ResourceNavigation>
    </PreviewPanelShell>
  );
}

function Collections() {
  const { q, preview } = Route.useSearch();
  const navigate = Route.useNavigate();
  const narrow = useNarrowWorkspace();
  const selectedLink = useRef<HTMLAnchorElement>(null);
  const browsing = useRef<HTMLDivElement>(null);
  const list = useInfiniteQuery(collectionsQueryOptions(q));
  const collections = list.data?.pages.flatMap((batch) => batch.items);
  function openPreview(id: string) {
    void navigate({ search: { q, preview: id }, resetScroll: false });
  }
  function closePreview() {
    const origin = selectedLink.current;
    void navigate({ search: { q }, resetScroll: false }).then(() =>
      (origin?.isConnected ? origin : browsing.current)?.focus({
        preventScroll: true,
      }),
    );
  }
  return (
    <>
      <CollectionToolbar
        title="Collections"
        search={
          <KeywordFilter
            inputId="collection-keyword"
            value={q ?? ''}
            label="Search collections"
            placeholder={narrow ? 'Search' : 'Search titles and descriptions'}
            maxLength={MAX_COLLECTION_TITLE_LENGTH}
            onApply={(search) =>
              void navigate({
                search: (previous) => ({ ...previous, q: search || undefined }),
                replace: true,
              })
            }
          />
        }
      />
      <div ref={browsing} tabIndex={-1} className="relative min-h-0 flex-1 overflow-clip">
        <CollectionListArea
          title="Collections"
          hasNextPage={list.hasNextPage}
          isFetchingNextPage={list.isFetchingNextPage}
          error={list.isFetchNextPageError ? list.error : null}
          loadMore={list.fetchNextPage}
          idleContent={null}
        >
          {list.isPending && <p role="status">Loading collections…</p>}
          {list.isLoadingError && (
            <div role="alert">
              {list.error.message}{' '}
              <Button variant="outline" onClick={() => void list.refetch()}>
                Try again
              </Button>
            </div>
          )}
          {collections?.length === 0 && (
            <ResourceListEmpty
              title={q ? 'No collections match your search.' : 'No collections yet.'}
            >
              {q
                ? 'Try another search or clear the search box.'
                : 'Ask your agent to create a collection and add entities, pages, records or assets to it.'}
            </ResourceListEmpty>
          )}
          <ResourceList className="gap-2">
            {collections?.map((collection) => (
              <li key={collection.readableId}>
                <Link
                  to="/app/collections/$id"
                  params={{ id: collection.readableId }}
                  search={{ q }}
                  {...previewLinkProps(
                    narrow ? undefined : () => openPreview(collection.readableId),
                  )}
                  ref={preview === collection.readableId ? selectedLink : undefined}
                  aria-current={preview === collection.readableId ? 'page' : undefined}
                  data-route-selected={preview === collection.readableId}
                  className={resourceCardVariants()}
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                    aria-hidden="true"
                  >
                    <Table2 className="size-5 stroke-[1.4]" />
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <strong className="truncate font-semibold text-sm" title={collection.title}>
                      {collection.title}
                    </strong>
                    {collection.description && (
                      <span className="truncate text-xs" title={collection.description}>
                        {collection.description}
                      </span>
                    )}
                    {collection.properties.length > 0 && (
                      <small className="truncate text-muted-foreground text-xs">
                        {collection.properties.map((field) => field.title).join(' · ')}
                      </small>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ResourceList>
        </CollectionListArea>
        {preview && <CollectionPreview key={preview} id={preview} onClose={closePreview} />}
      </div>
    </>
  );
}
