import { Elysia, t } from 'elysia';
import { toMarkdown } from 'mdast-util-to-markdown';
import { publicDirectoryPath, publicResourcePath } from '#backend/models/public-resources/paths.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';
import { DEFAULT_PUBLIC_SITE_NAME, markdownLinks, publicSiteMarkdown } from './markdown.ts';
import type { PublicHtmlRenderer } from './renderer.ts';
import { MARKDOWN_CSP, publicNotFound, publicReadingResponse } from './response.ts';

const INDEX_SIZE = 50;
const SITEMAP_SIZE = 1_000;
const indexQuery = t.Object({
  page: t.Optional(t.Integer({ minimum: 1, maximum: 1_000_000, default: 1 })),
});

export interface PublicSiteOptions {
  siteName?: string;
  renderer?: PublicHtmlRenderer;
  /** Serve the host's /robots.txt and /sitemap.xml. Defaults to false. */
  crawlerRoutes?: boolean;
}

export function createPublicDiscoveryController({
  publicResourcesService,
  publicOrigin,
  siteName = DEFAULT_PUBLIC_SITE_NAME,
  renderer,
  crawlerRoutes = false,
}: PublicSiteOptions & {
  publicResourcesService: Pick<PublicResourcesServiceContract, 'index'>;
  publicOrigin: string;
}) {
  const url = (path: string) => new URL(path, publicOrigin).href;
  const readIndex = async ({ query, request }: { query: { page?: number }; request: Request }) => {
    const page = query.page ?? 1;
    const index = await publicResourcesService.index({
      offset: (page - 1) * INDEX_SIZE,
      limit: INDEX_SIZE,
    });
    if (page > 1 && !index.entries.length) {
      return publicNotFound({ renderer, request });
    }
    const nextPage = page * INDEX_SIZE < index.total ? page + 1 : null;
    const canonicalUrl = url(publicDirectoryPath(page));
    const entries = index.entries.map((entry) => ({
      kind: entry.kind,
      title: entry.title,
      url: publicResourcePath(entry),
    }));
    const previousUrl = page > 1 ? publicDirectoryPath(page - 1) : null;
    const nextUrl = nextPage ? publicDirectoryPath(nextPage) : null;
    return publicReadingResponse({
      request,
      canonicalUrl,
      renderer,
      html: (view) => view.directory({ entries, previousUrl, nextUrl, canonicalUrl, siteName }),
      markdown: () =>
        toMarkdown({
          type: 'root',
          children: [
            { type: 'heading', depth: 1, children: [{ type: 'text', value: siteName }] },
            markdownLinks(entries),
            markdownLinks([
              ...(previousUrl ? [{ title: 'Previous pages', url: previousUrl }] : []),
              ...(nextUrl ? [{ title: 'More public content', url: nextUrl }] : []),
            ]),
          ],
        }),
    });
  };
  const app = new Elysia()
    .onBeforeHandle(({ set }) => {
      set.headers['cache-control'] = 'private, no-store';
      set.headers['x-content-type-options'] = 'nosniff';
      set.headers['content-security-policy'] = renderer?.contentSecurityPolicy ?? MARKDOWN_CSP;
      set.headers['referrer-policy'] = 'no-referrer';
    })
    .get('/public/directory', readIndex, { query: indexQuery, detail: { hide: true } })
    .get(
      '/llms.txt',
      () =>
        new Response(publicSiteMarkdown({ origin: publicOrigin, siteName, crawlerRoutes }), {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        }),
      { detail: { hide: true } },
    );
  if (!crawlerRoutes) {
    return app;
  }

  const xml = (body: string) =>
    new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
      headers: { 'content-type': 'application/xml; charset=utf-8' },
    });
  const loc = (path: string) => Bun.escapeHTML(url(path));
  return app
    .get(
      '/robots.txt',
      () =>
        new Response(
          `User-agent: *\nAllow: /public\nAllow: /$\nAllow: /llms.txt\nAllow: /sitemap.xml\nDisallow: /\n\nSitemap: ${url('/sitemap.xml')}\n`,
          {
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          },
        ),
      { detail: { hide: true } },
    )
    .get(
      '/sitemap.xml',
      async ({ query, request }) => {
        if (query.page === undefined) {
          const { total } = await publicResourcesService.index({ offset: 0, limit: 1 });
          const count = Math.max(1, Math.ceil(total / SITEMAP_SIZE));
          return xml(
            `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...Array(count).keys()].map((i) => `<sitemap><loc>${loc(`/sitemap.xml?page=${i + 1}`)}</loc></sitemap>`).join('')}</sitemapindex>`,
          );
        }
        const index = await publicResourcesService.index({
          offset: (query.page - 1) * SITEMAP_SIZE,
          limit: SITEMAP_SIZE,
        });
        if (query.page > 1 && !index.entries.length) {
          return publicNotFound({ renderer, request });
        }
        return xml(
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${loc('/public')}</loc></url><url><loc>${loc('/public/directory')}</loc></url>${index.entries.map((entry) => `<url><loc>${loc(publicResourcePath(entry))}</loc><lastmod>${Bun.escapeHTML(entry.modifiedAt)}</lastmod></url>`).join('')}</urlset>`,
        );
      },
      {
        query: t.Object({ page: t.Optional(t.Integer({ minimum: 1, maximum: 50_000 })) }),
        detail: { hide: true },
      },
    );
}
