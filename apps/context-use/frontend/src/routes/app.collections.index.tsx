import {
  MAX_COLLECTION_TITLE_LENGTH,
  MEMBER_TYPES,
  type MemberType,
} from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Table2 } from 'lucide-react';
import {
  CollectionListArea,
  CollectionToolbar,
} from '../components/knowledge/collection-workspace';
import { KeywordFilter } from '../components/knowledge/keyword-filter';
import { KnowledgeFilterPopover } from '../components/knowledge/knowledge-filter-popover';
import {
  ResourceList,
  ResourceListEmpty,
  resourceCardVariants,
} from '../components/knowledge/resource-list';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { useNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { collectionsQueryOptions } from '../queries/collections';

export const Route = createFileRoute('/app/collections/')({ component: Collections });

const memberLabels: Record<MemberType, string> = {
  entity: 'Entities',
  page: 'Pages',
  asset: 'Assets',
  record: 'Records',
};

function CollectionFilters() {
  const { q, memberType } = Route.useSearch();
  const navigate = Route.useNavigate();
  const apply = (type?: MemberType) =>
    void navigate({ search: { q, memberType: type }, replace: true });
  return (
    <KnowledgeFilterPopover title="Filter collections" filtered={Boolean(memberType)}>
      <div className="grid gap-1.5">
        <span className="font-medium text-xs">Contains</span>
        <Select<MemberType | 'all'>
          value={memberType ?? 'all'}
          onValueChange={(value) => apply(value === 'all' ? undefined : (value ?? undefined))}
        >
          <SelectTrigger className="w-full" aria-label="Contains">
            <SelectValue>
              {memberType ? memberLabels[memberType] : 'All resource types'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All resource types</SelectItem>
            {MEMBER_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {memberLabels[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={() => apply()}>
        Reset filters
      </Button>
    </KnowledgeFilterPopover>
  );
}

function Collections() {
  const { q, memberType } = Route.useSearch();
  const navigate = Route.useNavigate();
  const narrow = useNarrowWorkspace();
  const list = useInfiniteQuery(collectionsQueryOptions({ search: q, memberType }));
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
            placeholder={narrow ? 'Search' : 'Search collections'}
            maxLength={MAX_COLLECTION_TITLE_LENGTH}
            onApply={(search) =>
              void navigate({ search: { q: search || undefined, memberType }, replace: true })
            }
          />
        }
      >
        <CollectionFilters />
      </CollectionToolbar>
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
            title={
              memberType
                ? 'No collections match these filters.'
                : q
                  ? 'No collections match your search.'
                  : 'No collections yet.'
            }
          >
            {q || memberType
              ? 'Clear your search or change the filters.'
              : 'Ask your agent to create a collection and add entities, pages, records or assets to it.'}
          </ResourceListEmpty>
        )}
        <ResourceList className="gap-2">
          {collections?.map((collection) => (
            <li key={collection.readableId}>
              <Link
                to="/app/collections/$id"
                params={{ id: collection.readableId }}
                search={{ q, memberType }}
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
                  {collection.properties.length > 0 && (
                    <small className="truncate text-muted-foreground text-xs leading-relaxed">
                      {collection.properties.map((field) => field.title).join(' · ')}
                    </small>
                  )}
                </span>
                <small className="shrink-0 text-muted-foreground text-xs tabular-nums">
                  {collection.memberCount} {collection.memberCount === 1 ? 'resource' : 'resources'}
                </small>
              </Link>
            </li>
          ))}
        </ResourceList>
      </CollectionListArea>
    </>
  );
}
