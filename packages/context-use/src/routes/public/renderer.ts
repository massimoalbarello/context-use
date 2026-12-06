import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';

type Page = NonNullable<Awaited<ReturnType<PublicResourcesServiceContract['pageContent']>>>;
type Entity = NonNullable<Awaited<ReturnType<PublicResourcesServiceContract['entityContent']>>>;
type RecordContent = NonNullable<
  Awaited<ReturnType<PublicResourcesServiceContract['recordContent']>>
>;
type Entry = Awaited<ReturnType<PublicResourcesServiceContract['index']>>['entries'][number];

interface DocumentLocation {
  canonicalUrl: string;
  siteName?: string;
}

export interface PublicHtmlRenderer {
  contentSecurityPolicy: string;
  pagePreview(input: Page & { origin: string; siteName?: string }): string;
  emptyHomepage(input: DocumentLocation): string;
  page(input: Page & DocumentLocation & { markdownUrl: string }): string;
  entity(
    input: Omit<Entity, 'imagePublicId' | 'pages'> &
      DocumentLocation & {
        markdownUrl: string;
        imageUrl: string | null;
        pages: { title: string; url: string }[];
      },
  ): string;
  record(input: RecordContent & DocumentLocation & { markdownUrl: string }): string;
  directory(
    input: DocumentLocation & {
      entries: (Pick<Entry, 'kind' | 'title'> & { url: string })[];
      previousUrl: string | null;
      nextUrl: string | null;
    },
  ): string;
  notFound(): string;
}
