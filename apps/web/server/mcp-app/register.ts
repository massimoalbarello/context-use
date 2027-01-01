import { showResourceTool } from '@context-use/context-use/mcp';
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  // biome-ignore lint/suspicious/noDeprecatedImports: Only the raw-shape overload is deprecated. We use z.object().
  registerAppTool,
} from '@modelcontextprotocol/ext-apps/server';
import type { McpServer } from '@modelcontextprotocol/server';
import { mcpAppHtml, mcpAppUri } from './html.gen.ts';

export function registerMcpApp({
  server,
  instanceOrigin,
}: {
  server: McpServer;
  instanceOrigin: string;
}): void {
  const resourceMeta = {
    ui: { csp: { connectDomains: [instanceOrigin], resourceDomains: [instanceOrigin] } },
  };
  const showResource = showResourceTool();
  registerAppTool(
    server,
    showResource.name,
    {
      ...showResource.definition,
      _meta: { ui: { resourceUri: mcpAppUri } },
    },
    showResource.handle,
  );
  registerAppResource(
    server,
    'Context Use',
    mcpAppUri,
    {
      description:
        'View collections, records, pages, entities, and assets, and edit a selected page.',
      _meta: resourceMeta,
    },
    () => ({
      contents: [
        {
          uri: mcpAppUri,
          mimeType: RESOURCE_MIME_TYPE,
          text: mcpAppHtml,
          _meta: resourceMeta,
        },
      ],
    }),
  );
}
