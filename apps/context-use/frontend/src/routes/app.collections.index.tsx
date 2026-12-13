import { MAX_COLLECTION_TITLE_LENGTH } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Table2 } from 'lucide-react';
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
import { useNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { collectionsQueryOptions } from '../queries/collections';

export const Route = createFileRoute('/app/collections/')({ component: Collections });

function Collections() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const narrow = useNarrowWorkspace();
  const list = useInfiniteQuery(collectionsQueryOptions(q));
  const collections = list.data?.pages.flatMap((batch) => batch.items);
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
              void navigate({ search: { q: search || undefined }, replace: true })
            }
          />
        }
      />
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
    </>
  );
}
