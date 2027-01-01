import { MAX_CLIENT_NAME_LENGTH } from '#backend/models/client-name.ts';

export const MCP_CODE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type McpClientAuthorization = {
  id: string;
  ownerId: string;
  name: string;
  oauthClientId: string;
  verifiedClientId: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
};

export type McpOAuthClient = {
  clientId: string;
  verifiedClientId: string | null;
  suggestedName: string | null;
};

export type McpClientAuthorizationPrincipal = {
  ownerId: string;
  clientAuthorizationId: string;
  clientAuthorizationName: string;
};

export function normalizeMcpClientName(name: string): string | null {
  const normalized = name.trim();
  return normalized.length > 0 && normalized.length <= MAX_CLIENT_NAME_LENGTH ? normalized : null;
}
