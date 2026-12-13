import type { CollectionQuery } from '@context-use/context-use/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { CollectionProperties } from '../components/collections/collection-properties';
import { CollectionView } from '../components/collections/collection-view';
import type { McpAppClient, McpCollection, Page } from './client';
import { InlinePortrait } from './preview-portrait';
import { resourceQueryKey } from './queries';

export function PreviewCollections({
  resource,
  onOpen,
}: {
  resource: Pick<Page, 'collections' | 'collectionDefinitions'>;
  onOpen: (address: string) => void;
}) {
  return (
    <CollectionProperties
      resource={resource}
      renderCollection={(collection) => (
        <button
          type="button"
          className="break-words text-left"
          onClick={() => onOpen(collection.address)}
        >
          {collection.title}
        </button>
      )}
    />
  );
}

export function CollectionPreview({
  client,
  collection,
  query,
  onChange,
  onOpen,
}: {
  client: McpAppClient;
  collection: McpCollection;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
  onOpen: (address: string) => void;
}) {
  const results = useInfiniteQuery({
    queryKey: [...resourceQueryKey(collection.address), 'members', query],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      client.queryCollection({ address: collection.address, cursor: pageParam, query }),
    getNextPageParam: (batch) => batch.nextCursor,
  });
  return (
    <section className="grid grid-cols-1 gap-5">
      <h1 className="break-words font-semibold text-2xl">{collection.title}</h1>
      <CollectionView
        collection={collection}
        results={results}
        query={query}
        onChange={onChange}
        renderEntityAvatar={({ title, imageAddress }) => (
          <InlinePortrait client={client} address={imageAddress} name={title} />
        )}
        renderMember={(member) => (
          <button
            type="button"
            className="truncate text-left hover:underline"
            onClick={() => onOpen(member.address)}
          >
            {member.title}
          </button>
        )}
      />
    </section>
  );
}
