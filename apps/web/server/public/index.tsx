import type { PublicHtmlRenderer } from '@context-use/context-use';
import { DEFAULT_PUBLIC_SITE_NAME } from '../runtime-config.ts';
import { publicDocument } from './document.tsx';

export function publicIndexHtml({
  entries,
  previousUrl,
  nextUrl,
  canonicalUrl,
  siteName = DEFAULT_PUBLIC_SITE_NAME,
}: Parameters<PublicHtmlRenderer['directory']>[0]) {
  return publicDocument({
    title: siteName,
    siteName,
    description: 'Explore the pages and people shared publicly from this knowledge base.',
    canonicalUrl,
    children: (
      <article>
        <h1>{siteName}</h1>
        <p>
          Browse published pages and people. Each page shows the version its owner chose to share;
          unpublished edits stay private. Open a page for its Markdown version.
        </p>
        {entries.length ? (
          (['page', 'entity'] as const).map((kind) => {
            const group = entries.filter((entry) => entry.kind === kind);
            return group.length ? (
              <section key={kind} aria-labelledby={`index-${kind}`}>
                <h2 id={`index-${kind}`}>{kind === 'page' ? 'Pages' : 'Entities'}</h2>
                <ul>
                  {group.map((entry) => (
                    <li key={entry.url}>
                      <a href={entry.url}>{entry.title}</a>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null;
          })
        ) : (
          <p>No public content is listed here yet.</p>
        )}
        {previousUrl || nextUrl ? (
          <nav className="pagination" aria-label="Index pages">
            {previousUrl ? (
              <a rel="prev" href={previousUrl}>
                Previous pages
              </a>
            ) : null}
            {nextUrl ? (
              <a rel="next" href={nextUrl}>
                More public content
              </a>
            ) : null}
          </nav>
        ) : null}
      </article>
    ),
  });
}
