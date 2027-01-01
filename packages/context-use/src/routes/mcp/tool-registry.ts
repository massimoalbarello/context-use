import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import type { BuiltInAgentName } from '#backend/models/history/model.ts';
import type { KnowledgePageRevisionActor } from '#backend/models/knowledge-pages/model.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';

export type ToolPrincipal =
  | McpClientAuthorizationPrincipal
  | {
      ownerId: string;
      clientAuthorizationName: BuiltInAgentName;
    };

export function pageActor(principal: ToolPrincipal): KnowledgePageRevisionActor {
  return 'clientAuthorizationId' in principal
    ? {
        kind: 'mcp_client',
        clientAuthorizationId: principal.clientAuthorizationId,
        name: principal.clientAuthorizationName,
      }
    : { kind: 'owner', name: principal.clientAuthorizationName };
}

type Definition<T extends z.ZodType> = {
  title: string;
  description: string;
  inputSchema: T;
  outputSchema?: z.ZodType;
  annotations: ToolAnnotations;
  _meta?: Record<string, unknown>;
};

export interface ToolRegistry {
  registerTool<T extends z.ZodType>(
    name: string,
    definition: Definition<T>,
    handle: (input: z.output<T>) => CallToolResult | Promise<CallToolResult>,
  ): void;
}

export type WorkspaceTool = Definition<z.ZodType> & {
  execute(input: unknown): Promise<CallToolResult>;
};

export function collectTools(register: (registry: ToolRegistry) => void) {
  const tools = new Map<string, WorkspaceTool>();
  register({
    // biome-ignore lint/complexity/useMaxParams: Match the MCP SDK registration signature.
    registerTool(name, definition, handle) {
      if (tools.has(name)) {
        throw new Error(`Duplicate tool: ${name}`);
      }
      tools.set(name, {
        ...definition,
        async execute(input) {
          const result = await handle(await definition.inputSchema.parseAsync(input));
          if (!result.isError && definition.outputSchema) {
            await definition.outputSchema.parseAsync(result.structuredContent);
          }
          return result;
        },
      });
    },
  });
  return tools;
}
