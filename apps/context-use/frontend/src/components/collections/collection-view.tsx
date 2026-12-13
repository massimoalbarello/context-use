import type { Collection, CollectionQuery, MemberType } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FileInput, FileText, Image } from 'lucide-react';
import type { ReactNode } from 'react';
import { InfiniteScrollTrigger } from '../knowledge/infinite-scroll-trigger';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { CollectionControls } from './collection-controls';
import { PropertyValue, propertyIcons } from './collection-properties';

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

function nextSort({
  sort,
  property,
}: {
  sort: CollectionQuery['sort'];
  property: string;
}): CollectionQuery['sort'] {
  if (sort?.property !== property) {
    return { property, direction: 'asc' };
  }
  return sort.direction === 'asc' ? { property, direction: 'desc' } : undefined;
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
      <CollectionControls collection={collection} query={query} onChange={onChange} />
      <Table aria-label={collection.title}>
        <TableHeader>
          <TableRow className="text-muted-foreground hover:bg-transparent">
            <TableHead className="min-w-48 text-inherit">Name</TableHead>
            {collection.properties.map((field) => {
              const Icon = propertyIcons[field.type];
              const direction =
                query.sort?.property === field.key ? query.sort.direction : undefined;
              return (
                <TableHead
                  key={field.key}
                  aria-sort={
                    direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none'
                  }
                  className="min-w-36 border-l text-inherit"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-1.5 max-w-72"
                    onClick={() =>
                      onChange({
                        ...query,
                        sort: nextSort({ sort: query.sort, property: field.key }),
                      })
                    }
                  >
                    <Icon aria-hidden="true" />
                    <span className="truncate">{field.title}</span>
                    {direction === 'asc' && <ArrowUp aria-hidden="true" />}
                    {direction === 'desc' && <ArrowDown aria-hidden="true" />}
                  </Button>
                </TableHead>
              );
            })}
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
      {total !== undefined && (
        <p className="text-muted-foreground text-xs">
          {total === 0
            ? 'No matching resources'
            : `${total} ${total === 1 ? 'resource' : 'resources'}`}
        </p>
      )}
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
