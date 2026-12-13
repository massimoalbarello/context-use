import type { Collection, CollectionProperty } from '@context-use/context-use/client';
import { CalendarDays, CircleChevronDown, Table2, TextAlignStart } from 'lucide-react';
import type { ReactNode } from 'react';
import { temporalCoverageExpression } from '../../lib/temporal-coverage';
import { Badge } from '../ui/badge';

export const propertyIcons = {
  date: CalendarDays,
  category: CircleChevronDown,
  text: TextAlignStart,
};

export function PropertyValue({
  property,
  values,
}: {
  property: CollectionProperty;
  values: Record<string, string>;
}) {
  if (!Object.hasOwn(values, property.key)) {
    return <span className="text-muted-foreground/60">—</span>;
  }
  const value = temporalCoverageExpression(values[property.key]!);
  if (property.type === 'category') {
    return (
      <Badge variant="secondary" className="max-w-full rounded-md">
        <span className="truncate">{value}</span>
      </Badge>
    );
  }
  if (property.type === 'date') {
    return (
      <time dateTime={value}>
        {new Date(value).toLocaleDateString(undefined, {
          timeZone: 'UTC',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}
      </time>
    );
  }
  return value;
}

export function CollectionProperties<T extends Collection>({
  resource,
  renderCollection,
}: {
  resource: {
    collections: Record<string, Record<string, string>> | null;
    collectionDefinitions: T[];
  };
  renderCollection: (collection: T) => ReactNode;
}) {
  const { collections, collectionDefinitions } = resource;
  if (!collections) {
    return null;
  }
  return (
    <div className="mb-5 grid min-w-0 gap-5 border-b pb-5 text-sm">
      {collectionDefinitions.map((collection) => (
        <section
          key={collection.readableId}
          aria-label={collection.title}
          className="grid min-w-0 gap-2"
        >
          <div className="flex items-center gap-2 font-medium hover:underline">
            <Table2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            {renderCollection(collection)}
          </div>
          <dl className="grid grid-cols-[minmax(0,min(40%,12rem))_1fr] gap-x-4 gap-y-2 [overflow-wrap:anywhere]">
            {collection.properties.map((property) => {
              const Icon = propertyIcons[property.type];
              return (
                <div key={property.key} className="contents">
                  <dt className="flex items-start gap-2 text-muted-foreground">
                    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {property.title}
                  </dt>
                  <dd className="min-w-0 whitespace-pre-wrap">
                    <PropertyValue
                      property={property}
                      values={collections[collection.readableId] ?? {}}
                    />
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
