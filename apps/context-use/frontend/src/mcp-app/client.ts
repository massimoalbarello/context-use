import {
  type CollectionProperty,
  type CollectionQuery,
  isEmbeddableAssetMedia,
} from '@context-use/context-use/client';
import {
  CollectionAddressSchema,
  CollectionResultsSchema,
  KnowledgePageListOutputSchema,
  McpAssetSchema,
  McpAssetTransferRequestSchema,
  McpCollectionSchema,
  McpEntitySchema,
  McpKnowledgePageSchema,
  McpRecordSchema,
  PreviewAddressSchema,
} from '@context-use/context-use/mcp';
import type { App, AppEventMap } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { internalLink } from '../lib/internal-link';
import type { CreatePageVariables } from '../queries/pages';

export type McpRecord = z.infer<typeof McpRecordSchema>;
export type McpCollection = z.infer<typeof McpCollectionSchema>;
export type Entity = z.infer<typeof McpEntitySchema>;
export type Asset = z.infer<typeof McpAssetSchema>;
export type Page = z.infer<typeof McpKnowledgePageSchema>;

const resourceReaders = {
  collection: {
    tool: 'read_collection',
    schema: McpCollectionSchema.transform((value) => ({ kind: 'collection', value }) as const),
  },
  record: {
    tool: 'read_record',
    schema: McpRecordSchema.transform((value) => ({ kind: 'record', value }) as const),
  },
  page: {
    tool: 'read_knowledge_page',
    schema: McpKnowledgePageSchema.transform((value) => ({ kind: 'page', value }) as const),
  },
  entity: {
    tool: 'read_entity',
    schema: McpEntitySchema.transform((value) => ({ kind: 'entity', value }) as const),
  },
  asset: {
    tool: 'read_asset',
    schema: McpAssetSchema.transform((value) => ({ kind: 'asset', value }) as const),
  },
};

type ToolContent = Awaited<ReturnType<App['callServerTool']>>['content'];

function assetResult({ asset, content }: { asset: Asset; content?: ToolContent }) {
  const image = content?.find((block) => block.type === 'image');
  const imageSrc =
    image && isEmbeddableAssetMedia(image.mimeType)
      ? `data:${image.mimeType};base64,${image.data}`
      : undefined;
  return { kind: 'asset', value: asset, imageSrc } as const;
}

export function launchResource({
  result,
  input,
}: {
  result: AppEventMap['toolresult'];
  input?: AppEventMap['toolinput'];
}) {
  const notice = initialNotice(result);
  if (notice) {
    return { notice };
  }
  const meta = result._meta;
  const page = resourceReaders.page.schema.safeParse(meta?.page).data;
  const address =
    page?.value.address ??
    PreviewAddressSchema.safeParse(meta?.address ?? input?.arguments?.address).data;
  return {
    address,
    page,
    notice: address ? '' : 'Could not open this resource. Ask to show it again.',
  };
}

const ToolErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export class McpToolError extends Error {
  readonly code: string;
  constructor(error: z.infer<typeof ToolErrorSchema>['error']) {
    super(
      error.code === 'revision_conflict'
        ? 'This page changed elsewhere. Your draft has not been saved.'
        : error.message,
    );
    this.code = error.code;
  }
}

function toolFailure(result: { structuredContent?: unknown; isError?: boolean }) {
  const failure = ToolErrorSchema.safeParse(result.structuredContent);
  if (failure.success) {
    return new McpToolError(failure.data.error);
  }
  if (result.isError) {
    return new Error('The operation failed. Try again.');
  }
  if (
    z
      .object({ code: z.literal('hypermedia_curation_guide_required') })
      .safeParse(result.structuredContent).success
  ) {
    return new Error('The curation guide changed. Try again to use the current guide.');
  }
}

export class McpAppClient {
  constructor(
    readonly app: Pick<App, 'callServerTool' | 'openLink' | 'setupSizeChangedNotifications'>,
  ) {}

  private async call({ name, args = {} }: { name: string; args?: Record<string, unknown> }) {
    const result = await this.app.callServerTool({ name, arguments: args });
    const failure = toolFailure(result);
    if (failure) {
      throw failure;
    }
    return result;
  }

  async resource(address: string) {
    const kind = CollectionAddressSchema.safeParse(address).success
      ? 'collection'
      : internalLink(address)?.kind;
    if (!kind) {
      throw new Error('This resource cannot be previewed.');
    }
    if (kind === 'asset') {
      return this.readAsset(address);
    }
    const reader = resourceReaders[kind];
    const result = await this.call({ name: reader.tool, args: { address } });
    return reader.schema.parse(result.structuredContent);
  }

  async reorderCollection({ address, fields }: { address: string; fields: CollectionProperty[] }) {
    const result = await this.call({
      name: 'update_collection',
      args: {
        address,
        propertyOrder: fields.map((field) => field.key),
        changeMessage: 'Reordered collection columns',
      },
    });
    return McpCollectionSchema.parse(result.structuredContent);
  }

  async queryCollection({
    address,
    cursor,
    query,
  }: {
    address: string;
    cursor: string | null;
    query: CollectionQuery;
  }) {
    const result = await this.call({
      name: 'query_collection',
      args: { address, cursor: cursor ?? undefined, ...query },
    });
    return CollectionResultsSchema.parse(result.structuredContent);
  }

  async mentioningPages({
    address,
    cursor,
    limit,
  }: {
    address: string;
    cursor: string | null;
    limit: number;
  }) {
    const result = await this.call({
      name: 'list_knowledge_pages',
      args: { mentioningEntity: address, limit, cursor: cursor ?? undefined },
    });
    return KnowledgePageListOutputSchema.parse(result.structuredContent);
  }

  async readAsset(address: string) {
    const result = await this.call({
      name: resourceReaders.asset.tool,
      args: { address, includePreview: true },
    });
    return assetResult({
      asset: McpAssetSchema.parse(result.structuredContent),
      content: result.content,
    });
  }

  async downloadAsset({ address, signal }: { address: string; signal: AbortSignal }) {
    const result = await this.call({
      name: resourceReaders.asset.tool,
      args: { address, includeDownload: true },
    });
    const { download } = z
      .object({ download: McpAssetTransferRequestSchema })
      .parse(result.structuredContent);
    if (download.method !== 'GET') {
      throw new Error('Invalid download request.');
    }
    const response = await fetch(download.url, {
      headers: download.requiredHeaders,
      credentials: 'omit',
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      throw new Error('Could not load this file.');
    }
    return { response, origin: new URL(download.url).origin };
  }

  private async guideVersion() {
    const result = await this.call({ name: 'read_hypermedia_curation_guide' });
    return z.object({ guide_version: z.string() }).parse(result.structuredContent).guide_version;
  }

  async save({
    page,
    markdown,
    temporalCoverage,
    changeMessage,
  }: CreatePageVariables & { page: Page }) {
    const result = await this.call({
      name: 'save_knowledge_page_draft',
      args: {
        address: page.address,
        expectedRevisionNumber: page.revisionNumber,
        markdown,
        temporalCoverage,
        guide_version: await this.guideVersion(),
        changeMessage: changeMessage ?? 'Edited page in Context Use app',
      },
    });
    return McpKnowledgePageSchema.parse(result._meta?.page);
  }
}

export function initialNotice(result: { structuredContent?: unknown; isError?: boolean }) {
  const failure = toolFailure(result);
  if (failure) {
    return failure.message;
  }
  if (z.object({ archived: z.literal(true) }).safeParse(result.structuredContent).success) {
    return 'Page archived. You can restore it from the Archived filter in Context Use.';
  }
  return '';
}
