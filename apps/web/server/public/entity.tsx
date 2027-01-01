import type { PublicHtmlRenderer } from '@context-use/context-use';
import { ENTITY_TYPE_LABELS } from '@context-use/context-use/client';
import { publicDocument } from './document.tsx';

export function publicEntityHtml({
  name,
  markdownUrl,
  canonicalUrl,
  siteName,
  description,
  entityType,
  imageUrl,
  pages,
  modifiedAt,
}: Parameters<PublicHtmlRenderer['entity']>[0]): string {
  return publicDocument({
    title: name,
    description,
    canonicalUrl,
    siteName,
    markdownUrl,
    modifiedAt,
    children: (
      <article>
        <header className="entity-identity">
          {imageUrl ? (
            <img className="entity-portrait" src={imageUrl} alt={name} width="160" height="160" />
          ) : null}
          <div>
            {entityType ? <p className="entity-type">{ENTITY_TYPE_LABELS[entityType]}</p> : null}
            <h1>{name}</h1>
          </div>
        </header>
        <p className="entity-description">{description}</p>
        <section aria-labelledby="public-pages">
          <h2 id="public-pages">Public pages mentioning {name}</h2>
          {pages.length ? (
            <ul>
              {pages.map((page) => (
                <li key={page.url}>
                  <a href={page.url}>{page.title}</a>
                </li>
              ))}
            </ul>
          ) : (
            <p>No public pages mention {name} yet.</p>
          )}
        </section>
      </article>
    ),
  });
}
