import { z } from 'zod';
import { MAX_READABLE_ID_LENGTH, READABLE_ID_PATTERN } from '../readable-ids/model.ts';

export const MAX_OPTIONS = 100;
export const MAX_TITLE = 240;
export const MAX_DESCRIPTION = 240;
const MAX_PROPERTIES = 100;
const MAX_TEXT = 4000;
export const CollectionKey = z.string().max(MAX_READABLE_ID_LENGTH).regex(READABLE_ID_PATTERN);
export const CollectionTitle = z.string().trim().min(1).max(MAX_TITLE);
export const CollectionDescription = z.string().trim().min(1).max(MAX_DESCRIPTION);
const field = { key: CollectionKey, title: CollectionTitle };
export const CollectionProperty = z.discriminatedUnion('type', [
  z.strictObject({ ...field, type: z.literal('text') }),
  z.strictObject({ ...field, type: z.literal('date') }),
  z.strictObject({ ...field, type: z.literal('pageInterval') }),
  z.strictObject({
    ...field,
    type: z.literal('category'),
    options: z
      .array(CollectionTitle)
      .min(1)
      .max(MAX_OPTIONS)
      .refine((options) => new Set(options).size === options.length, 'Duplicate category option'),
  }),
]);
export const CollectionProperties = z
  .array(CollectionProperty)
  .max(MAX_PROPERTIES)
  .refine(
    (properties) => new Set(properties.map((p) => p.key)).size === properties.length,
    'Duplicate property key',
  )
  .refine(
    (properties) => properties.filter((p) => p.type === 'pageInterval').length <= 1,
    'A collection can have only one page interval property.',
  );
export const CollectionSchema = z.object({
  readableId: CollectionKey,
  title: CollectionTitle,
  description: CollectionDescription.nullable(),
  properties: CollectionProperties,
});
export type Collection = z.infer<typeof CollectionSchema>;
export type Property = z.infer<typeof CollectionProperty>;
export const CollectionPropertyOrder = z.array(CollectionKey).max(MAX_PROPERTIES);

export function updatedProperties({
  previous,
  properties,
  propertyOrder,
}: {
  previous: Property[];
  properties?: Property[];
  propertyOrder?: string[];
}) {
  if (!propertyOrder) {
    return properties ?? previous;
  }
  if (properties) {
    return;
  }
  const remaining = new Map(previous.map((field) => [field.key, field]));
  const ordered: Property[] = [];
  for (const key of propertyOrder) {
    const field = remaining.get(key);
    if (!field) {
      return;
    }
    remaining.delete(key);
    ordered.push(field);
  }
  return remaining.size ? undefined : ordered;
}

export const PropertyValue = z.string().max(MAX_TEXT);
export function valueError({
  property,
  value,
}: {
  property: Property;
  value: string;
}): string | undefined {
  if (property.type === 'date' && !z.iso.date().safeParse(value).success) {
    return 'Expected a calendar date in YYYY-MM-DD format.';
  }
  if (property.type === 'category' && !property.options.includes(value)) {
    return 'Unknown category option.';
  }
}
