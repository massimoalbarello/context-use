import { Elysia, StatusMap, t } from 'elysia';
import { SESSION_SECURITY_SCHEME } from '#backend/lib/auth/better-auth.ts';
import { ErrorResponseSchema } from '#backend/lib/errors.ts';
import { KnowledgePageRevisionParamsSchema } from '#backend/routes/api/pages/[pageReadableId]/revisions/model.ts';
import type { ownerPagePreview } from '../publication-reader.ts';
import type { PublicHtmlRenderer } from './renderer.ts';

export function createPagePublicationPreviewController({
  pagePreview,
  render,
  siteName,
}: {
  pagePreview: ReturnType<typeof ownerPagePreview>;
  render?: PublicHtmlRenderer['pagePreview'];
  siteName?: string;
}) {
  return new Elysia().get(
    '/pages/:pageReadableId/revisions/:revisionNumber/publication-preview',
    async ({ params, status, set, request }) => {
      set.headers['cache-control'] = 'private, no-store';
      const content = await pagePreview({
        headers: request.headers,
        readableId: params.pageReadableId,
        revisionNumber: params.revisionNumber,
      });
      return content
        ? status(StatusMap.OK, {
            revisionNumber: params.revisionNumber,
            markdown: content.markdown,
            html: render?.({
              siteName,
              ...content,
              origin: new URL(request.url).origin,
            }),
          })
        : status(StatusMap['Not Found'], {
            error:
              'Publication preview unavailable. The revision or its required public references may no longer be available.',
          });
    },
    {
      detail: {
        security: [{ [SESSION_SECURITY_SCHEME]: [] }],
        tags: ['Pages'],
        summary: 'Preview a saved revision as a public page',
      },
      params: KnowledgePageRevisionParamsSchema,
      response: {
        [StatusMap.Unauthorized]: ErrorResponseSchema,
        [StatusMap.OK]: t.Object({
          revisionNumber: t.Integer({ minimum: 1 }),
          markdown: t.String(),
          html: t.Optional(t.String()),
        }),
        [StatusMap['Not Found']]: ErrorResponseSchema,
      },
    },
  );
}
