import { remarkAssetLayout } from '@context-use/context-use/markdown';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { toString as markdownText } from 'mdast-util-to-string';
import { publicDocument } from './document.tsx';
import { PublicMarkdown } from './markdown.tsx';

export function publicPageHtml({
  markdownUrl,
  canonicalUrl,
  siteName,
  title,
  markdown,
  assetMedia,
  mentions,
  modifiedAt,
  linkTarget,
  origin,
  fragmentBase,
}: {
  markdownUrl?: string;
  canonicalUrl?: string;
  siteName?: string;
  title: string;
  markdown: string;
  assetMedia?: Record<string, string>;
  mentions?: Record<string, { name: string; imageUrl: string | null }>;
  modifiedAt: string;
  linkTarget?: '_top';
  origin?: string;
  fragmentBase?: 'about:srcdoc';
}): string {
  const tree = fromMarkdown(markdown);
  remarkAssetLayout()(tree);
  return publicDocument({
    title,
    canonicalUrl,
    siteName,
    description: markdownText(tree.children.find((node) => node.type === 'paragraph')) || title,
    modifiedAt,
    linkTarget,
    markdownUrl,
    children: (
      <article>
        <PublicMarkdown
          markdown={markdown}
          assetMedia={assetMedia}
          mentions={mentions}
          origin={origin ?? (canonicalUrl ? new URL(canonicalUrl).origin : undefined)}
          fragmentBase={fragmentBase}
        />
      </article>
    ),
  });
}
