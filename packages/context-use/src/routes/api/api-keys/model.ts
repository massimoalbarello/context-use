import { t } from 'elysia';
import type { OpenAPIV3 } from 'openapi-types';
import type { ApiSync } from '#backend/models/api-keys/model.ts';
import {
  API_SYNC_KINDS,
  MAX_API_KEY_NAME_LENGTH,
  UUID_V7_PATTERN,
} from '#backend/models/api-keys/model.ts';
import { ReadableIdSchema } from '#backend/routes/api/model.ts';

const SyncKindSchema = t.UnionEnum(API_SYNC_KINDS);

export const ApiKeySchema = t.Object({
  syncKind: SyncKindSchema,
  readableId: ReadableIdSchema,
  name: t.String({ minLength: 1, maxLength: MAX_API_KEY_NAME_LENGTH }),
  createdAt: t.String(),
  revokedAt: t.Nullable(t.String()),
});

export const ApiKeyListSchema = t.Object({ items: t.Array(ApiKeySchema) });

export const CreateApiKeyBodySchema = t.Object({
  syncKind: t.Optional(SyncKindSchema),
  name: t.String({ minLength: 1, maxLength: MAX_API_KEY_NAME_LENGTH }),
});

export const RotateApiKeyResponseSchema = t.Object({
  apiKey: t.String({ pattern: UUID_V7_PATTERN.source }),
});

export const CreateApiKeyResponseSchema = t.Object({
  key: ApiKeySchema,
  ...RotateApiKeyResponseSchema.properties,
});

export const ApiKeyParamsSchema = t.Object({ keyReadableId: ReadableIdSchema });

export function apiKeyResponse(key: ApiSync) {
  return {
    readableId: key.readableId,
    name: key.name,
    syncKind: key.syncKind,
    createdAt: key.createdAt,
    revokedAt: key.revokedAt,
  };
}

export const API_KEY_SECURITY_SCHEME = 'apiKeyBearer';
export const apiKeySecuritySchemes = {
  [API_KEY_SECURITY_SCHEME]: {
    type: 'http',
    scheme: 'bearer',
    description: 'API key issued by Context Use.',
  },
} satisfies Record<string, OpenAPIV3.SecuritySchemeObject>;
