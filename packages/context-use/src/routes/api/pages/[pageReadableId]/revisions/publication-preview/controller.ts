import { Elysia, StatusMap, t } from 'elysia';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { createAuthPlugin } from '#backend/lib/auth/plugin.ts';
import { ErrorResponseSchema } from '#backend/lib/errors.ts';
import { revisionRouteParams } from '#backend/routes/api/pages/[pageReadableId]/revisions/model.ts';
import type { PublicHtmlRenderer } from '#backend/routes/public/renderer.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';

export function createPagePublicationPreviewController({
  auth,
  publicResourcesService,
  render,
  siteName,
}: {
  auth: Auth;
  publicResourcesService: Pick<PublicResourcesServiceContract, 'pagePreview'>;
  render?: PublicHtmlRenderer['pagePreview'];
  siteName?: string;
}) {
  return new Elysia()
    .use(createAuthPlugin({ auth }))
    .onTransform(({ set }) => {
      set.headers['cache-control'] = 'private, no-store';
    })
    .guard({ auth: true, response: { [StatusMap.Unauthorized]: ErrorResponseSchema } })
    .get(
      '/pages/:pageReadableId/revisions/:revisionNumber/publication-preview',
      async ({ params, status, request, user }) => {
        const content = await publicResourcesService.pagePreview({
          ownerId: user.id,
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
          tags: ['Pages'],
          summary: 'Preview a saved revision as a public page',
        },
        ...revisionRouteParams,
        response: {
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
