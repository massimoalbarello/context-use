import type { PublicHtmlRenderer } from '@context-use/context-use';
import { PUBLIC_DOCUMENT_CSP } from './document.tsx';
import { publicEntityHtml } from './entity.tsx';
import { emptyPublicHomepageHtml } from './homepage.tsx';
import { publicIndexHtml } from './index.tsx';
import { publicNotFoundHtml } from './not-found.tsx';
import { publicPageHtml } from './page.tsx';
import { publicRecordHtml } from './record.tsx';

export const publicHtmlRenderer: PublicHtmlRenderer = {
  contentSecurityPolicy: PUBLIC_DOCUMENT_CSP,
  page: publicPageHtml,
  pagePreview: (input) =>
    publicPageHtml({ ...input, linkTarget: '_top', fragmentBase: 'about:srcdoc' }),
  emptyHomepage: emptyPublicHomepageHtml,
  entity: publicEntityHtml,
  directory: publicIndexHtml,
  notFound: publicNotFoundHtml,
  record: publicRecordHtml,
};

export const dashboardPublicSite = { renderer: publicHtmlRenderer, crawlerRoutes: true };
