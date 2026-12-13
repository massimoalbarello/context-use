import type { Collection, CollectionQuery } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { type UseQueryResult, useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useReorderCollection } from '../../lib/hooks/use-reorder-collection';
import { membersQueryOptions } from '../../queries/collections';
import { EntityAvatar } from '../entities/entity-link';
import { useResourceLink } from '../knowledge/resource-navigation';
import { CollectionView, type Member } from './collection-view';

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
      className="underline-offset-4 hover:underline aria-current:underline"
    >
      {member.title}
    </Link>
  );
}

export function CollectionTable({
  id,
  collection,
  query,
  onChange,
}: {
  id: string;
  collection: UseQueryResult<Collection>;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
}) {
  const order = useReorderCollection(id);
  const results = useInfiniteQuery(membersQueryOptions({ collectionReadableId: id, query }));
  return (
    <>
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
          onChange={onChange}
          renderEntityAvatar={({ title, image }) => (
            <EntityAvatar entity={{ name: title, image }} size="sm" />
          )}
          renderMember={(member) => <MemberLink member={member} />}
        />
      )}
    </>
  );
}
