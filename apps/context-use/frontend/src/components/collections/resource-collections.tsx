import { Link } from '@tanstack/react-router';
import { CollectionProperties, type Memberships } from './collection-properties';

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
