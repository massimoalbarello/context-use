import type { PublicHtmlRenderer } from '@context-use/context-use';
import { remarkEmailSignatures } from '@context-use/context-use/markdown';
import { publicDocument } from './document.tsx';
import { PublicMarkdown } from './markdown.tsx';

export function publicRecordHtml({
  markdownUrl,
  title,
  markdown,
  assetMedia,
  canonicalUrl,
  siteName,
}: Parameters<PublicHtmlRenderer['record']>[0]): string {
  return publicDocument({
    title,
    canonicalUrl,
    siteName,
    markdownUrl,
    children: (
      <article>
        <h1>{title}</h1>
        <PublicMarkdown
          origin={new URL(canonicalUrl).origin}
          markdown={markdown}
          remarkPlugins={[remarkEmailSignatures]}
          assetMedia={assetMedia}
          components={{
            h1: ({ children, node }) =>
              node?.position?.start.line === 1 && children === title ? null : <h2>{children}</h2>,
          }}
        />
      </article>
    ),
  });
}
