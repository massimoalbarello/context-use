import { Button } from '@repo/ui/button';
import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ChevronRight, Table2 } from 'lucide-react';
import { InfiniteScrollTrigger } from '../components/knowledge/infinite-scroll-trigger';
import { WorkspaceEmpty } from '../components/knowledge/workspace-empty';
import { collectionsQueryOptions } from '../queries/collections';

export const Route = createFileRoute('/app/collections/')({ component: Collections });

function Collections() {
  const list = useInfiniteQuery(collectionsQueryOptions);
  const collections = list.data?.pages.flatMap((batch) => batch.items);
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto px-5 pt-20 pb-10 md:px-10"
      data-collection-scroll
    >
      <div className="mx-auto max-w-3xl">
        <h1 className="mb-8 font-semibold text-3xl tracking-tight">Collections</h1>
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
          <WorkspaceEmpty
            eyebrow="Collections"
            title="Keep related resources together"
            description="Ask your agent to create a collection and add entities, pages, records or assets to it."
          />
        )}
        <ul className="divide-y">
          {collections?.map((collection) => (
            <li key={collection.readableId}>
              <Link
                to="/app/collections/$id"
                params={{ id: collection.readableId }}
                className="flex items-center gap-3 rounded-lg px-3 py-4 hover:bg-muted/60"
              >
                <Table2 className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-medium">{collection.title}</h2>
                  <p className="truncate text-muted-foreground text-sm">
                    {collection.properties.map((field) => field.title).join(' · ')}
                  </p>
                </div>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {collection.memberCount} {collection.memberCount === 1 ? 'resource' : 'resources'}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <InfiniteScrollTrigger
          hasNextPage={list.hasNextPage}
          isFetchingNextPage={list.isFetchingNextPage}
          error={list.isFetchNextPageError ? list.error : null}
          loadMore={list.fetchNextPage}
        />
      </div>
    </div>
  );
}
