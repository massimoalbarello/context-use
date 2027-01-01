import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { PreviewAddressSchema } from './coordinates.ts';
import { MCP_READ_TOOL_ANNOTATIONS } from './tool-annotations.ts';

export function showResourceTool() {
  return {
    name: 'show_resource',
    definition: {
      title: 'Show resource in chat',
      description:
        'Display a specific collection, record, page, entity, or asset to the user in chat, for example when asked to show a photo or open a page for editing. Use a known canonical address. For discovery or to answer a question, use the read tools. If several items match, offer their titles in chat before opening one.',
      inputSchema: z.object({ address: PreviewAddressSchema }),
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    handle: ({ address }: { address: string }): CallToolResult => ({
      content: [{ type: 'text', text: `Showing ${address} in Context Use.` }],
      _meta: { address },
    }),
  };
}
