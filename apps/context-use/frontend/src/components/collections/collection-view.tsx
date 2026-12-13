import type {
  Collection,
  CollectionProperty,
  CollectionQuery,
  MemberType,
} from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import type {
  InfiniteData,
  UseInfiniteQueryResult,
  UseMutationResult,
} from '@tanstack/react-query';
import { FileInput, FileText, Image } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { InfiniteScrollTrigger } from '../knowledge/infinite-scroll-trigger';
import { Table, TableBody, TableCell, TableHeader, TableRow } from '../ui/table';
import { CollectionColumnHeader } from './collection-controls';
import { PropertyValue } from './collection-properties';
import { ColumnDragArea, type ColumnOrder } from './column-order';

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
  order,
  query,
  onChange,
  results,
  renderEntityAvatar,
  renderMember,
}: {
  collection: Collection;
  order: UseMutationResult<Collection, Error, CollectionProperty[]>;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
  results: UseInfiniteQueryResult<InfiniteData<{ items: T[]; total: number }>>;
  renderEntityAvatar: (item: T) => ReactNode;
  renderMember: (item: T) => ReactNode;
}) {
  const empty = results.data?.pages[0]?.total === 0;
  const filtered = Boolean(query.filters?.length || query.resourceTypes?.length || query.search);
  const fields = order.isPending ? order.variables : collection.properties;
  const header = useRef<HTMLTableRowElement>(null);
  const movedKey = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!movedKey.current) {
      return;
    }
    const index = fields.findIndex((field) => field.key === movedKey.current);
    movedKey.current = null;
    // The first cell is always the member name.
    if (index >= 0) {
      header.current?.cells[index + 1]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [fields]);
  const columns: ColumnOrder = {
    fields,
    pending: order.isPending,
    move({ from, to }) {
      if (order.isPending || !fields[from] || !fields[to] || from === to) {
        return;
      }
      const next = [...fields];
      movedKey.current = fields[from].key;
      next.splice(from, 1);
      next.splice(to, 0, fields[from]);
      order.mutate(next);
    },
  };
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      {collection.description && (
        <p className="wrap-anywhere text-muted-foreground text-sm">{collection.description}</p>
      )}
      {order.isError && (
        <div role="alert" className="flex items-center gap-2 text-sm">
          Could not save the column order. {order.error.message}
          <Button size="sm" variant="ghost" onClick={order.reset}>
            Dismiss
          </Button>
        </div>
      )}
      <ColumnDragArea order={columns}>
        <Table aria-label={collection.title} className="w-auto">
          <TableHeader>
            <TableRow ref={header} className="text-muted-foreground hover:bg-transparent">
              <CollectionColumnHeader query={query} onChange={onChange} />
              {fields.map((field) => (
                <CollectionColumnHeader
                  key={field.key}
                  field={field}
                  order={fields.length > 1 ? columns : undefined}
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
                  <TableCell className="wrap-anywhere max-w-80 whitespace-normal">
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
                  {fields.map((field) => (
                    <TableCell
                      className="wrap-anywhere max-w-72 whitespace-pre-wrap border-l"
                      key={field.key}
                    >
                      <PropertyValue property={field} values={item.properties} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </ColumnDragArea>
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
      {(empty || filtered) && (
        <div className="flex items-center gap-3">
          {empty && <p className="text-muted-foreground text-xs">No matching resources</p>}
          {filtered && (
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
