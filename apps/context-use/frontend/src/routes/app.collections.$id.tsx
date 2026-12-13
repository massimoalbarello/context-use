import { type CollectionQuery, CollectionQuerySchema } from '@context-use/context-use/client';
import { Button, buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { CollectionView, type Member } from '../components/collections/collection-view';
import { EntityAvatar } from '../components/entities/entity-link';
import { useKnowledgeWorkspace } from '../components/knowledge/knowledge-workspace';
import { KnowledgeWorkspaceHeader } from '../components/knowledge/knowledge-workspace-header';
import { ResourceBrowser } from '../components/knowledge/resource-browser';
import { useResourceLink } from '../components/knowledge/resource-navigation';
import { useReorderCollection } from '../lib/hooks/use-reorder-collection';
import { type ResourceSearch, resourceSearch } from '../lib/resource-selection';
import { collectionQueryOptions, membersQueryOptions } from '../queries/collections';

export const Route = createFileRoute('/app/collections/$id')({
  validateSearch: (search: Record<string, unknown>): CollectionQuery & ResourceSearch => ({
    ...CollectionQuerySchema.safeParse(search).data,
    ...resourceSearch(search),
  }),
  component: CollectionDetail,
});

const paths = {
  entity: '/app/entities/$id',
  page: '/app/pages/$id',
  asset: '/app/assets/$id',
  record: '/app/records/$id',
} as const;

function MemberLink({ member }: { member: Member }) {
  const { onClick, preload, selected } = useResourceLink({
    kind: member.resourceType,
    readableId: member.readableId,
  });
  return (
    <Link
      to={paths[member.resourceType]}
      params={{ id: member.readableId }}
      search={{}}
      onClick={onClick}
      preload={preload}
      aria-current={selected ? 'true' : undefined}
      className="truncate underline-offset-4 hover:underline aria-current:underline"
    >
      {member.title}
    </Link>
  );
}

function CollectionDetail() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const listSearch = { q: search.q, memberType: search.memberType };
  const query = CollectionQuerySchema.parse(search);
  const navigate = Route.useNavigate();
  const { collapsed } = useKnowledgeWorkspace();
  const collection = useQuery(collectionQueryOptions(id));
  const order = useReorderCollection(id);
  const results = useInfiniteQuery(membersQueryOptions({ collectionReadableId: id, query }));
  return (
    <ResourceBrowser
      from="/app/collections/$id"
      toolbar={
        <KnowledgeWorkspaceHeader className={cn(collapsed && 'pl-14')}>
          <Link
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
            aria-label="Back to Collections"
            to="/app/collections"
            search={listSearch}
          >
            <ArrowLeft aria-hidden="true" /> Collections
          </Link>
          <h1 className="truncate font-semibold text-lg tracking-tight">
            {collection.data?.title}
          </h1>
        </KnowledgeWorkspaceHeader>
      }
    >
      <div data-collection-scroll className="size-full overflow-y-auto p-4 md:p-8">
        {collection.isPending && <p role="status">Loading collection…</p>}
        {collection.isError && (
          <div role="alert">
            {collection.error.message}{' '}
            <Button variant="outline" onClick={() => void collection.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {collection.data && (
          <CollectionView
            collection={collection.data}
            order={order}
            results={results}
            query={query}
            onChange={(next) =>
              void navigate({ search: { ...next, ...listSearch }, replace: true })
            }
            renderEntityAvatar={({ title, image }) => (
              <EntityAvatar entity={{ name: title, image }} size="sm" />
            )}
            renderMember={(member) => <MemberLink member={member} />}
          />
        )}
      </div>
    </ResourceBrowser>
  );
}
