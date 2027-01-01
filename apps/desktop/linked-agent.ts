import { agentProviderHeader } from '@context-use/context-use/mcp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { AgentHost } from '@repo/agent/controller';
import type { ModelTool } from '@repo/agent/run';
import { jsonSchema } from 'ai';
import { z } from 'zod';
import { cloudOrigin } from './connection.mjs';

const timeout = 30_000;

export function linkedWorkspace({
  origin,
  cookie,
  localWorkspaceId,
  request = fetch,
}: {
  origin: string;
  cookie: string;
  localWorkspaceId?: string;
  request?: (input: Request) => Promise<Response>;
}): AgentHost {
  const base = new URL('/api/agent/mcp', cloudOrigin(origin));
  function send({ input, headers = input.headers }: { input: Request; headers?: Headers }) {
    return request(
      new Request(input, {
        headers,
        redirect: 'error',
        signal: AbortSignal.any([input.signal, AbortSignal.timeout(timeout)]),
      }),
    );
  }
  function authenticated({ input, provider }: { input: Request; provider: string }) {
    const url = new URL(input.url);
    if (url.origin !== base.origin || url.pathname !== base.pathname) {
      throw new Error('Unexpected agent destination.');
    }
    const headers = new Headers(input.headers);
    headers.set(agentProviderHeader, provider);
    headers.set('origin', base.origin);
    headers.set('cookie', cookie);
    return send({ input, headers });
  }
  let connection: ReturnType<typeof connect> | undefined;
  function connect(provider: string) {
    let cached: Promise<Map<string, ModelTool>> | undefined;
    function invalidate() {
      cached = undefined;
    }
    const mcp = new Client(
      { name: 'context-use-desktop', version: '1.0.0' },
      {
        versionNegotiation: { mode: 'auto' },
        listChanged: { tools: { autoRefresh: false, onChanged: invalidate } },
      },
    );
    const ready = mcp.connect(
      new StreamableHTTPClientTransport(base, {
        fetch: (...[input, init]) => authenticated({ input: new Request(input, init), provider }),
      }),
    );
    async function discover() {
      await ready;
      const tools = new Map<string, ModelTool>();
      let cursor: string | undefined;
      do {
        const page = await mcp.listTools({ cursor });
        for (const tool of page.tools) {
          tools.set(tool.name, {
            title: tool.title ?? tool.name,
            description: tool.description ?? tool.name,
            annotations: tool.annotations ?? {},
            inputSchema: jsonSchema(tool.inputSchema),
            execute: async (input) => {
              try {
                const result = await mcp.callTool({
                  name: tool.name,
                  arguments: z.record(z.string(), z.unknown()).parse(input),
                });
                if (result.isError) {
                  invalidate();
                }
                return result;
              } catch (error) {
                invalidate();
                throw error;
              }
            },
          });
        }
        cursor = page.nextCursor;
      } while (cursor);
      return tools;
    }
    return { provider, mcp, tools: () => (cached ??= discover()) };
  }
  async function closeTools() {
    const current = connection;
    connection = undefined;
    await current?.mcp.close();
  }
  return {
    workspaceId: localWorkspaceId ?? base.origin,
    async toolsForAgent(provider) {
      if (connection && connection.provider !== provider) {
        await closeTools();
      }
      connection ??= connect(provider);
      try {
        return await connection.tools();
      } catch (error) {
        await closeTools();
        throw error;
      }
    },
    agent(input) {
      const url = new URL(input.url);
      if (url.origin !== base.origin || !url.pathname.startsWith('/mcp/asset-transfers/')) {
        throw new Error('Unexpected asset transfer destination.');
      }
      return send({ input });
    },
    closeTools,
  };
}
