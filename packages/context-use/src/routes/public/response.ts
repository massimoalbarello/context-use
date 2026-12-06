import Negotiator from 'negotiator';
import type { PublicHtmlRenderer } from './renderer.ts';
export const MARKDOWN_CSP = "default-src 'none'; sandbox";

export function publicReadingResponse({
  request,
  html,
  renderer,
  markdown,
  canonicalUrl,
  markdownUrl,
  status = 200,
}: {
  request: Request;
  html: (renderer: PublicHtmlRenderer) => string;
  renderer?: PublicHtmlRenderer;
  markdown: () => string;
  canonicalUrl?: string;
  markdownUrl?: string;
  status?: number;
}) {
  const mediaType = new Negotiator({
    headers: { accept: request.headers.get('accept') ?? '*/*' },
  }).mediaType(renderer ? ['text/html', 'text/markdown'] : ['text/markdown']);
  const headers = new Headers({
    vary: 'Accept',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': renderer?.contentSecurityPolicy ?? MARKDOWN_CSP,
    'referrer-policy': 'no-referrer',
  });
  const links = ['</llms.txt>; rel="describedby"'];
  if (canonicalUrl) {
    links.push(`<${canonicalUrl}>; rel="canonical"`);
  }
  if (markdownUrl) {
    links.push(`<${markdownUrl}>; rel="alternate"; type="text/markdown"`);
  }
  headers.set('link', links.join(', '));
  if (!mediaType) {
    headers.set('content-type', 'text/plain; charset=utf-8');
    return new Response(
      renderer
        ? 'Request text/html or text/markdown. Browse public content at /public/directory.'
        : 'Request text/markdown.',
      {
        status: 406,
        headers,
      },
    );
  }
  headers.set('content-type', `${mediaType}; charset=utf-8`);
  return new Response(mediaType === 'text/html' && renderer ? html(renderer) : markdown(), {
    status,
    headers,
  });
}

export function publicNotFound({
  request,
  markdown = false,
  renderer,
}: {
  request: Request;
  markdown?: boolean;
  renderer?: PublicHtmlRenderer;
}) {
  const content =
    '# Public content not found\n\nThis address is unavailable.\n\n[Browse public content](/public/directory) or use the [AI reading guide](/llms.txt).\n';
  if (markdown) {
    return new Response(content, {
      status: 404,
      headers: { 'content-type': 'text/markdown; charset=utf-8' },
    });
  }
  return publicReadingResponse({
    request,
    status: 404,
    markdown: () => content,
    html: (view) => view.notFound(),
    renderer,
  });
}
