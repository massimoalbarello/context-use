import { z } from 'zod';
import {
  CollectionDescription,
  CollectionProperties,
  CollectionPropertyOrder,
  CollectionTitle,
} from '#backend/models/collections/model.ts';
import { ChangeMessageSchema } from './change-message.ts';

export const CreateCollectionSchema = z.object({
  title: CollectionTitle,
  description: CollectionDescription.describe(
    'Briefly describe what belongs in this collection using terms the user might search for.',
  ),
  properties: CollectionProperties.optional().describe(
    'Ordered properties. Include at most one pageInterval with your own key and title (for example, "Trip dates"). It reads the current page temporalCoverage and is empty for other resources.',
  ),
  changeMessage: ChangeMessageSchema,
});
export const UpdateCollectionSchema = CreateCollectionSchema.partial({
  title: true,
  description: true,
}).extend({
  propertyOrder: CollectionPropertyOrder.optional().describe(
    'Reorder existing properties by listing every key once. Omit properties when setting propertyOrder.',
  ),
});
