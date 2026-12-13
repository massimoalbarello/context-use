import { createHeadlessApp } from '#backend/app.ts';
import { createOwnerAuth } from '#backend/lib/auth/owner-auth.ts';
import { createDashboardApp } from '../../../apps/context-use/server/app.ts';
import { syncProviderLocation } from '../../../apps/context-use/server/locations.ts';
import { dashboardPublicSite } from '../../../apps/context-use/server/public/renderer.ts';
import { unusedCollectionsService } from '../../../packages/context-use/test/support/app.ts';

type Headless = Parameters<typeof createHeadlessApp>[0];
type Dashboard = Parameters<typeof createDashboardApp>[0];
export function createApp(
  input: Omit<Headless, 'syncProviderLocation' | 'publicSite' | 'collectionsService'> & {
    collectionsService?: Headless['collectionsService'];
    frontendAssetsService: Dashboard['frontendAssetsService'];
    publicOwnerId: string;
    publicSiteName?: string;
  },
) {
  const auth = createOwnerAuth(input.auth);
  return createDashboardApp({
    ...input,

    context: {
      app: createHeadlessApp({
        collectionsService: unusedCollectionsService,
        ...input,
        auth,
        syncProviderLocation,
        publicSite: {
          publicOrigin: new URL(input.mcpServerUrl).origin,
          siteName: input.publicSiteName,
          ...dashboardPublicSite,
          publicOwnerId: input.publicOwnerId,
        },
      }),
      getSession: auth.getSession,
      ownerRegistration: input.ownerRegistrationService,
    },
  });
}
