import { z } from 'zod';

export const HISTORY_RESOURCE_TYPES = ['entity', 'page', 'asset', 'record', 'collection'] as const;
export const HISTORY_ACTIONS = ['created', 'updated', 'archived', 'unarchived', 'deleted'] as const;

export const HistoryEventSchema = z.object({
  resourceType: z.enum(HISTORY_RESOURCE_TYPES),
  action: z.enum(HISTORY_ACTIONS),
});
export type HistoryEvent = z.infer<typeof HistoryEventSchema>;
