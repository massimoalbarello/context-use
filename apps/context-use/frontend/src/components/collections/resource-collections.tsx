import { Link } from '@tanstack/react-router';
import type { KnowledgePage } from '../../queries/pages';
import { CollectionProperties } from './collection-properties';

export type Memberships = Pick<KnowledgePage, 'collections' | 'collectionDefinitions'>;
export function ResourceCollections({ resource }: { resource: Memberships }) {
  return (
    <CollectionProperties
      resource={resource}
      renderCollection={(collection) => (
        <Link
          to="/app/collections/$id"
          params={{ id: collection.readableId }}
          search={{}}
          className="break-words"
        >
          {collection.title}
        </Link>
      )}
    />
  );
}
