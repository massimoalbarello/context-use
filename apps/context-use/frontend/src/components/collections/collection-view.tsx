import type { Collection, CollectionQuery, MemberType } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { FileInput, FileText, Image } from 'lucide-react';
import type { ReactNode } from 'react';
import { InfiniteScrollTrigger } from '../knowledge/infinite-scroll-trigger';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '../ui/table';
import { CollectionColumnHeader } from './collection-controls';
import { PropertyValue } from './collection-properties';

const resourceIcons = { page: FileText, record: FileInput, asset: Image };
export type Member = {
  resourceType: MemberType;
  readableId: string;
  title: string;
  properties: Record<string, string>;
};

function MemberIcon({ type }: { type: keyof typeof resourceIcons }) {
  const Icon = resourceIcons[type];
  return <Icon className="size-4 shrink-0 text-muted-foreground" aria-label={type} />;
}

export function CollectionView<T extends Member>({
  collection,
  query,
  onChange,
  results,
  renderEntityAvatar,
  renderMember,
}: {
  collection: Collection;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
  results: UseInfiniteQueryResult<InfiniteData<{ items: T[]; total: number }>>;
  renderEntityAvatar: (item: T) => ReactNode;
  renderMember: (item: T) => ReactNode;
}) {
  const total = results.data?.pages[0]?.total;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <Table aria-label={collection.title}>
        <TableHeader>
          <TableRow className="text-muted-foreground hover:bg-transparent">
            <CollectionColumnHeader query={query} onChange={onChange} />
            {collection.properties.map((field) => (
              <CollectionColumnHeader
                key={field.key}
                field={field}
                query={query}
                onChange={onChange}
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {results.data?.pages
            .flatMap((batch) => batch.items)
            .map((item) => (
              <TableRow key={`${item.resourceType}/${item.readableId}`}>
                <TableCell className="max-w-80">
                  <div className="flex items-center gap-2 font-medium">
                    {item.resourceType === 'entity' ? (
                      <>
                        <span className="sr-only">entity</span>
                        {renderEntityAvatar(item)}
                      </>
                    ) : (
                      <MemberIcon type={item.resourceType} />
                    )}
                    {renderMember(item)}
                  </div>
                </TableCell>
                {collection.properties.map((field) => (
                  <TableCell className="max-w-72 truncate border-l" key={field.key}>
                    <PropertyValue property={field} values={item.properties} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
        </TableBody>
      </Table>
      {results.isPending && <p role="status">Loading members…</p>}
      {results.isLoadingError && (
        <div role="alert">
          {results.error.message}{' '}
          {query.sort && (
            <Button variant="ghost" onClick={() => onChange({ ...query, sort: undefined })}>
              Clear sort
            </Button>
          )}
          <Button variant="outline" onClick={() => void results.refetch()}>
            Try again
          </Button>
        </div>
      )}
      <div className="flex items-center gap-3">
        {total !== undefined && (
          <p className="text-muted-foreground text-xs">
            {total === 0
              ? 'No matching resources'
              : `${total} ${total === 1 ? 'resource' : 'resources'}`}
          </p>
        )}
        {(query.filters?.length || query.resourceTypes?.length || query.search) && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            onClick={() => onChange({ sort: query.sort })}
          >
            Clear filters
          </Button>
        )}
      </div>
      <InfiniteScrollTrigger
        hasNextPage={results.hasNextPage}
        isFetchingNextPage={results.isFetchingNextPage}
        error={results.isFetchNextPageError ? results.error : null}
        loadMore={() => results.fetchNextPage({ cancelRefetch: false })}
        idleContent={null}
      />
    </div>
  );
}
