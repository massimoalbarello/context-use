import { createHeadlessApp } from '#backend/app.ts';
import { createOwnerAuth } from '#backend/lib/auth/owner-auth.ts';
import { ownerPagePreview, publishedResources } from '#backend/routes/publication-reader.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';
import { createDashboardApp } from '../../../apps/context-use/server/app.ts';
import { syncProviderLocation } from '../../../apps/context-use/server/locations.ts';
import { publicHtmlRenderer } from '../../../apps/context-use/server/public/renderer.ts';

type Headless = Parameters<typeof createHeadlessApp>[0];
type Dashboard = Parameters<typeof createDashboardApp>[0];
export function createApp(
  input: Omit<Headless, 'syncProviderLocation' | 'publicSite' | 'pagePreview'> & {
    frontendAssetsService: Dashboard['frontendAssetsService'];
    publicOwnerId: string;
    publicResourcesService: PublicResourcesServiceContract;
    publicSiteName?: string;
  },
) {
  const auth = createOwnerAuth(input.auth);
  return createDashboardApp({
    ...input,

    context: {
      app: createHeadlessApp({
        pagePreview: ownerPagePreview({ auth, resources: input.publicResourcesService }),
        ...input,
        auth,
        syncProviderLocation,
        publicSite: {
          publicOrigin: new URL(input.mcpServerUrl).origin,
          siteName: input.publicSiteName,
          renderer: publicHtmlRenderer,
          publicResourcesService: publishedResources({
            resources: input.publicResourcesService,
            ownerId: input.publicOwnerId,
          }),
        },
      }),
      getSession: auth.getSession,
      ownerRegistration: input.ownerRegistrationService,
    },
  });
}
