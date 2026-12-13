import { z } from 'zod';
import { type Collection, CollectionKey, PropertyValue, valueError } from './model.ts';

export const ResourceCollections = z
  .record(CollectionKey, z.record(CollectionKey, PropertyValue))
  .nullable();
export type ResourceCollections = z.infer<typeof ResourceCollections>;
export const CollectionsPatch = z.record(
  CollectionKey,
  z.record(CollectionKey, PropertyValue.nullable()).nullable(),
);
export type CollectionsPatch = z.infer<typeof CollectionsPatch>;
export type MembershipError = {
  state: 'invalid_collection_property';
  collection: string;
  property?: string;
  message: string;
  allowedValues?: string[];
};

function validate({
  definition,
  values,
}: {
  definition: Collection;
  values: Record<string, string | null>;
}): MembershipError | undefined {
  const collection = definition.readableId;
  for (const [property, value] of Object.entries(values)) {
    const field = definition.properties.find((p) => p.key === property);
    if (!field) {
      return {
        state: 'invalid_collection_property',
        collection,
        property,
        message: 'Unknown property.',
      };
    }
    if (field.type === 'pageInterval') {
      return {
        state: 'invalid_collection_property',
        collection,
        property,
        message: 'Page intervals are read-only. Edit temporalCoverage on the page instead.',
      };
    }
    if (value === null) {
      continue;
    }
    const message = valueError({ property: field, value });
    if (message) {
      return {
        state: 'invalid_collection_property',
        collection,
        property,
        message,
        ...(field.type === 'category' ? { allowedValues: field.options } : {}),
      };
    }
  }
}

export function patchMemberships({
  current,
  patch,
  definitions,
}: {
  current: ResourceCollections;
  patch: CollectionsPatch;
  definitions: Collection[];
}): MembershipError | { state: 'valid'; collections: ResourceCollections } {
  const next = new Map(Object.entries(current ?? {}));
  const schemas = new Map(definitions.map((c) => [c.readableId, c]));
  for (const [collection, values] of Object.entries(patch)) {
    const definition = schemas.get(collection);
    if (!definition) {
      return { state: 'invalid_collection_property', collection, message: 'Collection not found.' };
    }
    if (values === null) {
      next.delete(collection);
      continue;
    }
    const error = validate({ definition, values });
    if (error) {
      return error;
    }
    const properties = { ...next.get(collection) };
    for (const [key, value] of Object.entries(values)) {
      if (value === null) {
        delete properties[key];
      } else {
        properties[key] = value;
      }
    }
    next.set(collection, properties);
  }
  return { state: 'valid', collections: next.size ? Object.fromEntries(next) : null };
}

export interface ResourceMemberships {
  collections: ResourceCollections;
  collectionDefinitions: Collection[];
}
