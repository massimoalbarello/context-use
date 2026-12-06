import { Elysia, StatusMap, t } from 'elysia';
import { ErrorResponseSchema, NotFoundError } from '#backend/lib/errors.ts';
import { isEmbeddableAssetMedia, isVideoAssetMedia } from '#backend/models/assets/presentation.ts';
import {
  PUBLIC_RESOURCE_ROUTES,
  publicResourcePath,
} from '#backend/models/public-resources/paths.ts';
import { AssetContentHeadersSchema } from '#backend/routes/asset-content-response.ts';
import { revalidatedAssetContentResponse } from '#backend/routes/revalidated-asset-content-response.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';
import { createPublicDiscoveryController } from './discovery-controller.ts';
import { publicEntityMarkdown } from './markdown.ts';
import type { PublicHtmlRenderer } from './renderer.ts';
import { MARKDOWN_CSP, publicNotFound, publicReadingResponse } from './response.ts';

export function createPublicController({
  publicResourcesService,
  publicOwnerId,
  publicOrigin,
  siteName,
  renderer,
}: {
  publicResourcesService: Omit<PublicResourcesServiceContract, 'pagePreview'>;
  publicOwnerId: string;
  publicOrigin: string;
  siteName?: string;
  renderer?: PublicHtmlRenderer;
}) {
  const readHomepage = async ({ request }: { request: Request }) => {
    const content = await publicResourcesService.homepageContent({ ownerId: publicOwnerId });
    const canonicalUrl = new URL('/public', publicOrigin).href;
    const markdownUrl = content
      ? `${publicResourcePath({ kind: 'page', publicId: content.publicId })}/markdown`
      : undefined;
    return publicReadingResponse({
      renderer,
      request,
      canonicalUrl,
      markdownUrl,
      html: (view) =>
        content && markdownUrl
          ? view.page({ ...content, markdownUrl, canonicalUrl, siteName })
          : view.emptyHomepage({ canonicalUrl, siteName }),
      markdown: () =>
        content?.markdown ??
        '# Nothing published yet\n\nThis knowledge base doesn’t have a public homepage yet. [Browse public content](/public/directory) or use the [AI reading guide](/llms.txt).\n',
    });
  };
  return new Elysia()
    .use(
      createPublicDiscoveryController({ publicResourcesService, publicOrigin, siteName, renderer }),
    )
    .onBeforeHandle(({ set }) => {
      set.headers['cache-control'] = 'private, no-store';
      set.headers['x-content-type-options'] = 'nosniff';
      set.headers['content-security-policy'] = renderer?.contentSecurityPolicy ?? MARKDOWN_CSP;
      set.headers['referrer-policy'] = 'no-referrer';
    })
    .get('/public', readHomepage, {
      detail: { tags: ['Public site'], summary: 'Read the public homepage', security: [] },
    })
    .get(
      PUBLIC_RESOURCE_ROUTES.entity,
      async ({ params, request }) => {
        const content = await publicResourcesService.entityContent({ publicId: params.publicId });
        if (!content) {
          return publicNotFound({ renderer, request });
        }
        const path = publicResourcePath({ kind: 'entity', publicId: params.publicId });
        const canonicalUrl = new URL(path, publicOrigin).href;
        const markdownUrl = `${path}/markdown`;
        return publicReadingResponse({
          renderer,
          request,
          canonicalUrl,
          markdownUrl,
          html: (view) =>
            view.entity({
              name: content.name,
              description: content.description,
              entityType: content.entityType,
              modifiedAt: content.modifiedAt,
              imageUrl: content.imagePublicId
                ? publicResourcePath({ kind: 'asset', publicId: content.imagePublicId })
                : null,
              pages: content.pages.map((page) => ({
                title: page.title,
                url: publicResourcePath({ kind: 'page', publicId: page.publicId }),
              })),
              markdownUrl,
              canonicalUrl,
              siteName,
            }),
          markdown: () => publicEntityMarkdown(content),
        });
      },
      {
        params: t.Object({ publicId: t.String() }),
        detail: { tags: ['Entities'], summary: 'Read an active public entity', security: [] },
        response: {
          [StatusMap.OK]: t.String(),
          [StatusMap['Not Found']]: t.String(),
          [StatusMap['Not Acceptable']]: t.String(),
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get(
      PUBLIC_RESOURCE_ROUTES.page,
      async ({ params, request }) => {
        const content = await publicResourcesService.pageContent({ publicId: params.publicId });
        if (!content) {
          return publicNotFound({ renderer, request });
        }
        const path = publicResourcePath({ kind: 'page', publicId: params.publicId });
        const canonicalUrl = new URL(path, publicOrigin).href;
        const markdownUrl = `${path}/markdown`;
        return publicReadingResponse({
          renderer,
          request,
          canonicalUrl,
          markdownUrl,
          html: (view) =>
            view.page({
              ...content,
              markdownUrl,
              canonicalUrl,
              siteName,
            }),
          markdown: () => content.markdown,
        });
      },
      {
        params: t.Object({ publicId: t.String() }),
        detail: { tags: ['Pages'], summary: 'Read an active public page', security: [] },
        response: {
          [StatusMap.OK]: t.String(),
          [StatusMap['Not Found']]: t.String(),
          [StatusMap['Not Acceptable']]: t.String(),
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get(
      `${PUBLIC_RESOURCE_ROUTES.page}/markdown`,
      async ({ params, request }) => {
        const content = await publicResourcesService.pageContent({ publicId: params.publicId });
        if (!content) {
          return publicNotFound({ renderer, request, markdown: true });
        }
        return new Response(content.markdown, {
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            link: '</llms.txt>; rel="describedby"',
          },
        });
      },
      {
        params: t.Object({ publicId: t.String() }),
        detail: {
          tags: ['Pages'],
          summary: 'Read safe Markdown for an active public page',
          security: [],
        },
        response: {
          [StatusMap.OK]: t.String(),
          [StatusMap['Not Found']]: t.String(),
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get(
      `${PUBLIC_RESOURCE_ROUTES.entity}/markdown`,
      async ({ params, request }) => {
        const content = await publicResourcesService.entityContent({ publicId: params.publicId });
        if (!content) {
          return publicNotFound({ renderer, request, markdown: true });
        }
        return new Response(publicEntityMarkdown(content), {
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            link: '</llms.txt>; rel="describedby"',
          },
        });
      },
      { params: t.Object({ publicId: t.String() }), detail: { hide: true } },
    )
    .get(
      PUBLIC_RESOURCE_ROUTES.record,
      async ({ params, request }) => {
        const content = await publicResourcesService.recordContent({ publicId: params.publicId });
        if (!content) {
          throw new NotFoundError();
        }
        const path = publicResourcePath({ kind: 'record', publicId: params.publicId });
        const canonicalUrl = new URL(path, publicOrigin).href;
        const markdownUrl = `${path}/markdown`;
        return publicReadingResponse({
          request,
          renderer,
          canonicalUrl,
          markdownUrl,
          markdown: () => content.markdown,
          html: (view) => view.record({ ...content, canonicalUrl, markdownUrl, siteName }),
        });
      },
      {
        params: t.Object({ publicId: t.String() }),
        detail: { tags: ['Records'], summary: 'Read an active public record', security: [] },
        response: {
          [StatusMap.OK]: t.String(),
          [StatusMap['Not Found']]: ErrorResponseSchema,
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get(
      `${PUBLIC_RESOURCE_ROUTES.record}/markdown`,
      async ({ params }) => {
        const content = await publicResourcesService.recordContent({ publicId: params.publicId });
        if (!content) {
          throw new NotFoundError();
        }
        return new Response(content.markdown, {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
      },
      {
        params: t.Object({ publicId: t.String() }),
        detail: {
          tags: ['Records'],
          summary: 'Read safe Markdown for an active public record',
          security: [],
        },
        response: {
          [StatusMap.OK]: t.String(),
          [StatusMap['Not Found']]: ErrorResponseSchema,
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get(
      PUBLIC_RESOURCE_ROUTES.asset,
      async ({ params, request }) => {
        const content = await publicResourcesService.assetContent({ publicId: params.publicId });
        if (!content) {
          throw new NotFoundError();
        }
        const response = revalidatedAssetContentResponse({
          asset: content.asset,
          blob: content.blob,
          request,
          cacheKey: params.publicId,
          inline:
            isEmbeddableAssetMedia(content.asset.mediaType) ||
            isVideoAssetMedia(content.asset.mediaType),
        });
        response.headers.set('content-security-policy', "default-src 'none'; sandbox");
        return response;
      },
      {
        // Private and unknown identifiers must take the same not-found path.
        params: t.Object({ publicId: t.String() }),
        headers: AssetContentHeadersSchema,
        detail: { tags: ['Assets'], summary: 'Stream an active public asset', security: [] },
        response: {
          [StatusMap.OK]: t.File(),
          [StatusMap['Partial Content']]: t.File(),
          [StatusMap['Not Modified']]: t.Void(),
          [StatusMap['Range Not Satisfiable']]: t.Void(),
          [StatusMap['Not Found']]: ErrorResponseSchema,
          [StatusMap['Internal Server Error']]: ErrorResponseSchema,
        },
      },
    )
    .get('/public/*', ({ request }) => publicNotFound({ renderer, request }), {
      detail: { hide: true },
    });
}
