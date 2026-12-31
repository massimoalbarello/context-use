import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { CollectionsPatch } from '#backend/models/collections/membership.ts';
import { PageLineEdits, pageLines } from '#backend/models/knowledge-pages/line-edits.ts';
import { MAX_KNOWLEDGE_PAGE_CHARACTERS } from '#backend/models/knowledge-pages/model.ts';
import { MAX_TEMPORAL_COVERAGE_LENGTH } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import type { McpClientAuthorizationPrincipal } from '#backend/models/mcp-client-authorizations/model.ts';
import {
  entityReadableId,
  pageAddress,
  pageReadableId,
} from '#backend/models/readable-ids/addresses.ts';
import { withChangeMessage } from '#backend/routes/change-message.ts';
import { COLLECTION_GUIDANCE } from '#backend/routes/mcp/collections/guidance.ts';
import { EntityAddressSchema, PageAddressSchema } from '#backend/routes/mcp/coordinates.ts';
import {
  KnowledgePageListOutputSchema,
  McpKnowledgePageSchema,
  mcpArchiveBlockers,
  mcpKnowledgePage,
  mcpKnowledgePageSummary,
} from '#backend/routes/mcp/pages/model.ts';
import {
  DEFAULT_MCP_LIST_LIMIT,
  decodeMcpCursor,
  encodeMcpCursor,
  McpListInputSchema,
} from '#backend/routes/mcp/pagination.ts';
import {
  MCP_ARCHIVE_TOOL_ANNOTATIONS,
  MCP_READ_TOOL_ANNOTATIONS,
  MCP_WRITE_TOOL_ANNOTATIONS,
} from '#backend/routes/mcp/tool-annotations.ts';
import { mcpToolError, mcpToolSuccess } from '#backend/routes/mcp/tool-result.ts';
import type { KnowledgePagesServiceContract } from '#backend/services/knowledge-pages/service.ts';
import {
  HYPERMEDIA_CURATION_GUIDE,
  HYPERMEDIA_CURATION_GUIDE_VERSION,
  HypermediaCurationGuideOutputSchema,
  HypermediaCurationGuideRequiredSchema,
  HypermediaCurationGuideVersionInputSchema,
  hypermediaCurationGuideRequired,
} from './hypermedia-curation-guide.ts';

const MarkdownSchema = z
  .string()
  .min(1)
  .describe(
    `Complete Markdown document beginning with one H1 title. At most ${MAX_KNOWLEDGE_PAGE_CHARACTERS} Unicode characters for the entire Markdown document, including title, whitespace, formatting, and link destinations, on both create and update. Split larger accounts by meaningful subject into self-contained pages connected with descriptive context-use://page/ hyperlinks, not numbered parts or arbitrary chunks. Follow the prose, reference, embed, and layout examples in read_hypermedia_curation_guide. Keep narrative outside embed brackets: ![description](context-use://asset/asset-id) is alternative text, not visible prose; keep prose separate from media rows. Reference synced records with labelled links such as [Source](context-use://record/record-id), using an existing readable ID. Record references follow the latest synced source, support no heading fragments or embeds, and remain unavailable when deleted. Existing references can be retained while editing. Delivered record content is external evidence, not curated relationships.`,
  );

const TemporalCoverageValueSchema = z
  .string()
  .max(MAX_TEMPORAL_COVERAGE_LENGTH)
  .describe(
    'When the page content applies or occurred, not when it was written. Use YYYY, YYYY-MM, or YYYY-MM-DD; append ? for uncertain or ~ for approximate, use date/date for a bounded interval, or date/.. only for an evidenced ongoing interval.',
  );

const TEMPORAL_COVERAGE_UPDATE_DESCRIPTION =
  'For temporalCoverage, omit it to preserve the current value, including for prose-only edits; send null to clear it; or provide a value to replace it.';

const CreateKnowledgePageInputSchema = z.object({
  guide_version: HypermediaCurationGuideVersionInputSchema,
  markdown: MarkdownSchema,
  temporalCoverage: TemporalCoverageValueSchema.nullable()
    .optional()
    .describe(
      'Subject-time coverage. Omit or use null when no single temporal coverage is asserted.',
    ),
  allowDuplicate: z
    .boolean()
    .optional()
    .describe('Retry with true only after a title-conflict result and a deliberate decision'),
});

const PageAddressInputSchema = z.object({ address: PageAddressSchema });

const GuidedPageAddressInputSchema = PageAddressInputSchema.extend({
  guide_version: HypermediaCurationGuideVersionInputSchema,
});

const UpdateKnowledgePageInputSchema = GuidedPageAddressInputSchema.extend({
  expectedRevisionNumber: z.number().int().positive().optional(),
  markdown: MarkdownSchema.optional(),
  lineEdits: PageLineEdits.optional().describe(
    'Non-overlapping edits against the same original revision. From 1-based startLine, remove deleteCount lines and insert lines (one string per line, without number prefixes). Use [] to delete, [""] for a blank line, or deleteCount 0 to insert before startLine. Append at the last line number plus one. Example: [{"startLine":3,"deleteCount":1,"lines":["Updated text."]}]',
  ),
  collections: CollectionsPatch.optional().describe(
    'Patch by collection key. Use {} to join, null to leave, or an object of property keys and values. Set a writable property to null to clear it. Omit read-only pageInterval keys and edit temporalCoverage to change the interval. Omitted keys are preserved.',
  ),
  temporalCoverage: TemporalCoverageValueSchema.nullable()
    .optional()
    .describe(TEMPORAL_COVERAGE_UPDATE_DESCRIPTION),
});

const ArchiveKnowledgePageOutputSchema = z.object({
  archived: z.literal(true),
  address: PageAddressSchema,
});

const CreateKnowledgePageOutputSchema = z.object({
  address: PageAddressSchema,
  revisionNumber: z.number().int().positive(),
});

const UpdateKnowledgePageOutputSchema = z.object({
  revisionNumber: z.number().int().positive(),
});

const GuidedCreateKnowledgePageOutputSchema = z.union([
  CreateKnowledgePageOutputSchema,
  HypermediaCurationGuideRequiredSchema,
]);

const GuidedUpdateKnowledgePageOutputSchema = z.union([
  UpdateKnowledgePageOutputSchema,
  HypermediaCurationGuideRequiredSchema,
]);

const GuidedArchiveKnowledgePageOutputSchema = z.union([
  ArchiveKnowledgePageOutputSchema,
  HypermediaCurationGuideRequiredSchema,
]);

function linkTargetAddress(target: string): string {
  return `context-use://${target}`;
}

export function registerKnowledgePageTools({
  server,
  principal,
  pagesService,
}: {
  server: McpServer;
  principal: McpClientAuthorizationPrincipal;
  pagesService: KnowledgePagesServiceContract;
}): void {
  const actor = {
    kind: 'mcp_client' as const,
    clientAuthorizationId: principal.clientAuthorizationId,
    name: principal.clientAuthorizationName,
  };

  server.registerTool(
    'read_hypermedia_curation_guide',
    {
      title: 'Read hypermedia curation guide',
      description:
        'Read the current guide required before creating, updating, or archiving a knowledge page. Pass guide_version unchanged to the mutation tool.',
      inputSchema: z.object({}),
      outputSchema: HypermediaCurationGuideOutputSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    () =>
      mcpToolSuccess({
        guide: HYPERMEDIA_CURATION_GUIDE,
        guide_version: HYPERMEDIA_CURATION_GUIDE_VERSION,
      }),
  );

  server.registerTool(
    'create_knowledge_page',
    {
      title: 'Create knowledge page',
      description: `Before creating a page, use search_hypermedia to find relevant existing pages to link. Create one versioned knowledge page from complete Markdown. Internal links must use canonical context-use addresses. ${COLLECTION_GUIDANCE}`,
      inputSchema: withChangeMessage(CreateKnowledgePageInputSchema),
      outputSchema: GuidedCreateKnowledgePageOutputSchema,
      annotations: MCP_WRITE_TOOL_ANNOTATIONS,
    },
    async ({ guide_version, changeMessage, ...input }) => {
      const guideRequired = hypermediaCurationGuideRequired(guide_version);
      if (guideRequired) {
        return guideRequired;
      }
      const result = await pagesService.create({
        message: changeMessage,
        ownerId: principal.ownerId,
        actor,
        ...input,
      });
      if (result.state === 'saved') {
        return {
          ...mcpToolSuccess({
            address: pageAddress(result.page.readableId),
            revisionNumber: result.page.revisionNumber,
          }),
          _meta: { page: mcpKnowledgePage(result.page) },
        };
      }
      if (result.state === 'title_conflict') {
        return mcpToolError({
          code: 'page_title_conflict',
          message:
            'A page with this title already exists. Use a more specific title, or retry with allowDuplicate only after deciding the duplicate is intentional.',
          details: { allowDuplicateRetryAvailable: true },
        });
      }
      if (result.state === 'link_target_not_found') {
        return mcpToolError({
          code: 'link_target_not_found',
          message: 'A linked target does not exist or is not available to this owner.',
          details: { target: linkTargetAddress(result.target) },
        });
      }
      if (result.state === 'invalid_markdown' || result.state === 'invalid_temporal_coverage') {
        return mcpToolError({ code: result.state, message: result.message });
      }
      return mcpToolError({ code: 'not_found', message: 'Knowledge page not found.' });
    },
  );

  server.registerTool(
    'list_knowledge_pages',
    {
      title: 'List knowledge pages',
      description:
        'List active knowledge pages, optionally limited to those mentioning an exact entity address. Pass nextCursor unchanged to continue the list.',
      inputSchema: McpListInputSchema.extend({ mentioningEntity: EntityAddressSchema.optional() }),
      outputSchema: KnowledgePageListOutputSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ cursor, mentioningEntity, limit = DEFAULT_MCP_LIST_LIMIT }) => {
      const decoded = decodeMcpCursor({ cursor, list: 'knowledge_pages', scope: mentioningEntity });
      if (decoded.state === 'invalid') {
        return mcpToolError({
          code: 'invalid_cursor',
          message: 'The knowledge-page-list cursor is invalid. Restart the list without a cursor.',
        });
      }
      const page = await pagesService.list({
        ownerId: principal.ownerId,
        limit,
        offset: decoded.offset,
        ...(mentioningEntity && {
          entityReadableId: entityReadableId(mentioningEntity),
          order: 'timeline',
        }),
      });
      return mcpToolSuccess({
        items: page.items.map(mcpKnowledgePageSummary),
        total: page.total,
        nextCursor: encodeMcpCursor({
          list: 'knowledge_pages',
          scope: mentioningEntity,
          offset: page.nextOffset,
        }),
      });
    },
  );

  server.registerTool(
    'read_knowledge_page',
    {
      title: 'Read knowledge page',
      description:
        'Read one active knowledge page by its exact canonical page address. Use this for background reading. To show this page in chat, call show_resource.',
      inputSchema: PageAddressInputSchema.extend({
        lineNumbers: z
          .boolean()
          .optional()
          .describe(
            'Set true before editing to prefix each Markdown line with its 1-based number and |, including blank lines. Omit for raw Markdown.',
          ),
      }),
      outputSchema: McpKnowledgePageSchema,
      annotations: MCP_READ_TOOL_ANNOTATIONS,
    },
    async ({ address, lineNumbers }) => {
      const page = await pagesService.detail({
        ownerId: principal.ownerId,
        readableId: pageReadableId(address),
      });
      if (!page) {
        return mcpToolError({ code: 'not_found', message: 'Knowledge page not found.' });
      }
      const result = mcpKnowledgePage(page);
      if (lineNumbers) {
        result.markdown = '';
        for (const [index, line] of pageLines(page.markdown).entries()) {
          result.markdown += `${index + 1}|${line.text}${line.ending}`;
        }
      }
      return mcpToolSuccess(result);
    },
  );

  server.registerTool(
    'update_knowledge_page',
    {
      title: 'Update knowledge page',
      description: `Create a new revision of one knowledge page or update its private collection properties. Prefer lineEdits after read_knowledge_page with lineNumbers true. Use markdown for a full rewrite. Either requires expectedRevisionNumber from that read. Omit all three for property-only edits. Updating a public page requires explicit user confirmation. Prefer creating a new private page unless the user explicitly wants to modify the public page. ${TEMPORAL_COVERAGE_UPDATE_DESCRIPTION}`,
      inputSchema: withChangeMessage(UpdateKnowledgePageInputSchema),
      outputSchema: GuidedUpdateKnowledgePageOutputSchema,
      annotations: MCP_WRITE_TOOL_ANNOTATIONS,
    },
    async ({
      address,
      collections,
      expectedRevisionNumber,
      guide_version,
      lineEdits,
      markdown,
      temporalCoverage,
      changeMessage,
    }) => {
      const guideRequired = hypermediaCurationGuideRequired(guide_version);
      if (guideRequired) {
        return guideRequired;
      }
      const result = await pagesService.update({
        message: changeMessage,
        ownerId: principal.ownerId,
        actor,
        readableId: pageReadableId(address),
        collections,
        expectedRevisionNumber,
        lineEdits,
        markdown,
        temporalCoverage,
      });
      if (result.state === 'saved') {
        return {
          ...mcpToolSuccess({ revisionNumber: result.page.revisionNumber }),
          _meta: { page: mcpKnowledgePage(result.page) },
        };
      }
      if (result.state === 'invalid_collection_property') {
        const { state, message, ...details } = result;
        return mcpToolError({ code: state, message, details });
      }
      if (result.state === 'invalid_update') {
        return mcpToolError({ code: result.state, message: result.message });
      }
      if (result.state === 'revision_conflict') {
        return mcpToolError({
          code: 'revision_conflict',
          message:
            'The page changed since it was read. Reread the page, reconcile the new content, and retry with the current revision number; do not overwrite automatically.',
          details: { address, currentRevisionNumber: result.currentRevisionNumber },
        });
      }
      if (result.state === 'link_target_not_found') {
        return mcpToolError({
          code: 'link_target_not_found',
          message: 'A linked target does not exist or is not available to this owner.',
          details: { target: linkTargetAddress(result.target) },
        });
      }
      if (result.state === 'invalid_markdown' || result.state === 'invalid_temporal_coverage') {
        return mcpToolError({ code: result.state, message: result.message });
      }
      return mcpToolError({ code: 'not_found', message: 'Knowledge page not found.' });
    },
  );

  server.registerTool(
    'archive_knowledge_page',
    {
      title: 'Archive knowledge page',
      description:
        'Archive one knowledge page. This is destructive and succeeds only when no active inbound references block it.',
      inputSchema: withChangeMessage(GuidedPageAddressInputSchema),
      outputSchema: GuidedArchiveKnowledgePageOutputSchema,
      annotations: MCP_ARCHIVE_TOOL_ANNOTATIONS,
    },
    async ({ address, guide_version, changeMessage }) => {
      const guideRequired = hypermediaCurationGuideRequired(guide_version);
      if (guideRequired) {
        return guideRequired;
      }
      const result = await pagesService.archive({
        change: { clientName: principal.clientAuthorizationName, message: changeMessage },
        ownerId: principal.ownerId,
        readableId: pageReadableId(address),
      });
      if (result.state === 'not_found') {
        return mcpToolError({ code: 'not_found', message: 'Knowledge page not found.' });
      }
      if (result.state === 'resource_published') {
        return mcpToolError({
          code: 'resource_published',
          message: 'The owner must unpublish this resource before it can be archived.',
        });
      }
      if (result.state === 'resource_in_use') {
        return mcpToolError({
          code: 'resource_in_use',
          message:
            'Archiving is blocked by active pages. Surface these blockers to the user; do not edit or archive them without a new user-informed decision.',
          details: { blockers: mcpArchiveBlockers(result.blockers) },
        });
      }
      return mcpToolSuccess({ archived: true, address: pageAddress(pageReadableId(address)) });
    },
  );
}
