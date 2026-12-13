import { t } from 'elysia';
import { HISTORY_ACTIONS, HISTORY_RESOURCE_TYPES } from '#backend/models/history/event.ts';

const ResourceTypeSchema = t.UnionEnum(HISTORY_RESOURCE_TYPES, { default: undefined });

export const HistoryQuerySchema = t.Object({
  resourceType: t.Optional(ResourceTypeSchema),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
  cursor: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
});

export const HistoryPageSchema = t.Object({
  items: t.Array(
    t.Object({
      sequence: t.Integer(),
      resourceType: ResourceTypeSchema,
      readableId: t.String(),
      name: t.String(),
      action: t.UnionEnum(HISTORY_ACTIONS),
      message: t.String(),
      clientName: t.Nullable(t.String()),
      details: t.Array(t.String()),
      pageRevisionNumber: t.Nullable(t.Integer()),
      createdAt: t.Date(),
      available: t.Boolean(),
    }),
  ),
  nextCursor: t.Nullable(t.String()),
});
