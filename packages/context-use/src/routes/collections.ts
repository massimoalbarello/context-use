import { z } from 'zod';
import {
  CollectionProperties,
  CollectionPropertyOrder,
  CollectionTitle,
} from '#backend/models/collections/model.ts';
import { ChangeMessageSchema } from './change-message.ts';

export const CreateCollectionSchema = z.object({
  title: CollectionTitle,
  properties: CollectionProperties.optional(),
  changeMessage: ChangeMessageSchema,
});
export const UpdateCollectionSchema = CreateCollectionSchema.extend({
  title: CollectionTitle.optional(),
  propertyOrder: CollectionPropertyOrder.optional().describe(
    'Reorder existing properties by listing every key once. Omit properties when setting propertyOrder.',
  ),
});
