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
  properties: CollectionProperties.optional(),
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
