import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { mcpClientAuthorizationId } from '#backend/models/mcp-client-authorizations/authorization-id.ts';
import {
  MCP_CODE_CHALLENGE_PATTERN,
  type McpClientAuthorizationPrincipal,
  normalizeMcpClientName,
} from '#backend/models/mcp-client-authorizations/model.ts';
import type { McpClientAuthorizationsRepositoryContract } from '#backend/repositories/mcp-client-authorizations/repository.ts';

export class McpClientAuthorizationsService {
  private readonly clientAuthorizations: McpClientAuthorizationsRepositoryContract;

  private readonly onApproved: (ownerId: string) => Promise<void>;

  constructor({
    clientAuthorizations,
    onApproved,
  }: {
    clientAuthorizations: McpClientAuthorizationsRepositoryContract;
    onApproved: (ownerId: string) => Promise<void>;
  }) {
    this.onApproved = onApproved;
    this.clientAuthorizations = clientAuthorizations;
  }

  private isOwner(actorId: string): boolean {
    return actorId === OWNER_USER_ID;
  }

  async authorizationClient(input: { actorId: string; clientId: string }) {
    if (!this.isOwner(input.actorId)) {
      return { state: 'forbidden' as const };
    }
    const client = await this.clientAuthorizations.oauthClient({ clientId: input.clientId });
    return client ? { state: 'found' as const, client } : { state: 'not_found' as const };
  }

  async approve(input: { actorId: string; clientId: string; codeChallenge: string; name: string }) {
    if (!this.isOwner(input.actorId)) {
      return { state: 'forbidden' as const };
    }
    const name = normalizeMcpClientName(input.name);
    if (!name || !MCP_CODE_CHALLENGE_PATTERN.test(input.codeChallenge)) {
      return { state: 'invalid' as const };
    }
    const client = await this.clientAuthorizations.oauthClient({ clientId: input.clientId });
    if (!client) {
      return { state: 'not_found' as const };
    }
    const result = await this.clientAuthorizations.approve({
      id: mcpClientAuthorizationId({
        ownerId: input.actorId,
        oauthClientId: client.clientId,
        codeChallenge: input.codeChallenge,
      }),
      ownerId: input.actorId,
      name,
      oauthClientId: client.clientId,
      verifiedClientId: client.verifiedClientId,
      now: new Date().toISOString(),
    });
    if (result.state === 'approved') {
      await this.onApproved(result.clientAuthorization.ownerId);
    }
    return result;
  }

  async list(input: { actorId: string }) {
    if (!this.isOwner(input.actorId)) {
      return { state: 'forbidden' as const };
    }
    return {
      state: 'found' as const,
      clientAuthorizations: await this.clientAuthorizations.list({ ownerId: input.actorId }),
    };
  }

  async rename(input: { actorId: string; clientAuthorizationId: string; name: string }) {
    if (!this.isOwner(input.actorId)) {
      return { state: 'forbidden' as const };
    }
    const name = normalizeMcpClientName(input.name);
    if (!name) {
      return { state: 'invalid' as const };
    }
    return await this.clientAuthorizations.rename({
      ownerId: input.actorId,
      clientAuthorizationId: input.clientAuthorizationId,
      name,
      updatedAt: new Date().toISOString(),
    });
  }

  async archive(input: { actorId: string; clientAuthorizationId: string }) {
    if (!this.isOwner(input.actorId)) {
      return { state: 'forbidden' as const };
    }
    const archived = await this.clientAuthorizations.archive({
      ownerId: input.actorId,
      clientAuthorizationId: input.clientAuthorizationId,
      archivedAt: new Date().toISOString(),
    });
    return { state: archived ? ('archived' as const) : ('not_found' as const) };
  }

  async authenticate(input: {
    ownerId: string;
    oauthClientId: string;
    clientAuthorizationId: string;
  }): Promise<McpClientAuthorizationPrincipal | null> {
    if (!this.isOwner(input.ownerId)) {
      return null;
    }
    const clientAuthorization = await this.clientAuthorizations.activePrincipal(input);
    return clientAuthorization
      ? {
          ownerId: clientAuthorization.ownerId,
          clientAuthorizationId: clientAuthorization.id,
          clientAuthorizationName: clientAuthorization.name,
        }
      : null;
  }
}

export type McpClientAuthorizationsServiceContract = Pick<
  McpClientAuthorizationsService,
  'authorizationClient' | 'approve' | 'list' | 'rename' | 'archive' | 'authenticate'
>;
