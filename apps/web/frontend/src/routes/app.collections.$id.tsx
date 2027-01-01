import { type CollectionQuery, CollectionQuerySchema } from '@context-use/context-use/client';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { CollectionTable } from '../components/collections/collection-table';
import { CollectionHeading } from '../components/collections/collection-view';
import { DetailHeader, DetailShell } from '../components/knowledge/detail-shell';
import { ExpandedResource, ResourceBrowser } from '../components/knowledge/resource-browser';
import { ResourceDetailHeading } from '../components/knowledge/resource-detail-heading';
import { ResourceName } from '../components/knowledge/resource-name';
import { PrivateBadge } from '../components/publications/publication-appearance';
import { isNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { type ResourceSearch, resourceSearch } from '../lib/resource-selection';
import { collectionQueryOptions } from '../queries/collections';

export const Route = createFileRoute('/app/collections/$id')({
  validateSearch: (search: Record<string, unknown>): CollectionQuery & ResourceSearch => ({
    ...CollectionQuerySchema.safeParse(search).data,
    ...resourceSearch(search),
  }),
  component: CollectionDetail,
});

function CollectionDetail() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const listSearch = { q: search.q };
  const query = CollectionQuerySchema.parse(search);
  const navigate = Route.useNavigate();
  const collection = useQuery(collectionQueryOptions(id));
  function backToBrowsing() {
    void navigate({
      to: '/app/collections',
      replace: true,
      search: isNarrowWorkspace() ? listSearch : { ...listSearch, preview: id, ...query },
    });
  }
  return (
    <ResourceBrowser from="/app/collections/$id">
      <ExpandedResource onBack={backToBrowsing}>
        <DetailShell className="grid-cols-1">
          {collection.data && (
            <DetailHeader>
              <ResourceDetailHeading actions={null} context={<PrivateBadge />}>
                Collection
              </ResourceDetailHeading>
              <CollectionHeading
                description={collection.data.description}
                className="text-lg leading-relaxed"
              >
                <ResourceName className="wrap-anywhere">{collection.data.title}</ResourceName>
              </CollectionHeading>
            </DetailHeader>
          )}
          <CollectionTable
            id={id}
            collection={collection}
            query={query}
            onChange={(next) =>
              void navigate({ search: { ...next, ...listSearch }, replace: true })
            }
          />
        </DetailShell>
      </ExpandedResource>
    </ResourceBrowser>
  );
}
