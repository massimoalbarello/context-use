import { z } from 'zod';
import {
  type Collection,
  CollectionKey,
  MAX_OPTIONS,
  MAX_TITLE,
  type Property,
  PropertyValue,
  valueError,
} from './model.ts';

const MAX_FILTERS = 30;
const filter = z.union([
  z.strictObject({ property: CollectionKey, operator: z.enum(['isEmpty', 'isNotEmpty']) }),
  z.strictObject({
    property: CollectionKey,
    operator: z.enum(['equals', 'contains', 'before', 'after', 'onOrBefore', 'onOrAfter']),
    value: PropertyValue,
  }),
  z.strictObject({
    property: CollectionKey,
    operator: z.literal('in'),
    value: z.array(PropertyValue).min(1).max(MAX_OPTIONS),
  }),
]);
export const MEMBER_TYPES = ['entity', 'page', 'asset', 'record'] as const;
export type MemberType = (typeof MEMBER_TYPES)[number];
export const CollectionQuerySchema = z.object({
  resourceTypes: z.array(z.enum(MEMBER_TYPES)).min(1).max(MEMBER_TYPES.length).optional(),
  search: z.string().max(MAX_TITLE).optional(),
  filters: z.array(filter).max(MAX_FILTERS).optional(),
  sort: z
    .strictObject({
      property: CollectionKey.nullable().describe(
        'Property key, or null for the member name or title',
      ),
      direction: z.enum(['asc', 'desc']),
    })
    .optional(),
});
export type CollectionQuery = z.infer<typeof CollectionQuerySchema>;
export type CollectionFilter = z.infer<typeof filter>;
export const operators: Record<Property['type'], readonly CollectionFilter['operator'][]> = {
  text: ['equals', 'contains', 'isEmpty', 'isNotEmpty'],
  date: [
    'equals',
    'contains',
    'before',
    'after',
    'onOrBefore',
    'onOrAfter',
    'isEmpty',
    'isNotEmpty',
  ],
  category: ['equals', 'contains', 'in', 'isEmpty', 'isNotEmpty'],
};
export function queryError({
  collection,
  query,
}: {
  collection: Collection;
  query: CollectionQuery;
}): string | undefined {
  const properties = new Map(collection.properties.map((p) => [p.key, p]));
  if (query.sort?.property && !properties.has(query.sort.property)) {
    return `Unknown sort property: ${query.sort.property}.`;
  }
  for (const filter of query.filters ?? []) {
    const property = properties.get(filter.property);
    if (!property) {
      return `Unknown property: ${filter.property}.`;
    }
    const error = filterError({ property, filter });
    if (error) {
      return error;
    }
  }
}

function filterError({ property, filter }: { property: Property; filter: CollectionFilter }) {
  if (!operators[property.type].includes(filter.operator)) {
    return `Invalid operator for ${property.key}: ${filter.operator}.`;
  }
  if ('value' in filter && filter.operator !== 'contains') {
    for (const value of Array.isArray(filter.value) ? filter.value : [filter.value]) {
      const error = valueError({ property, value });
      if (error) {
        return `${property.key}: ${error}`;
      }
    }
  }
}
