import { createHeadlessApp } from '#backend/app.ts';
import { createOwnerAuth } from '#backend/lib/auth/owner-auth.ts';
import { ownerPagePreview, publishedResources } from '#backend/routes/publication-reader.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';
import { createDashboardApp } from '../../../server/app.ts';
import { syncProviderLocation } from '../../../server/locations.ts';

type Headless = Parameters<typeof createHeadlessApp>[0];
type Dashboard = Parameters<typeof createDashboardApp>[0];
export function createApp(
  input: Omit<Headless, 'syncProviderLocation'> & {
    frontendAssetsService: Dashboard['frontendAssetsService'];
    publicOwnerId: string;
    publicResourcesService: PublicResourcesServiceContract;
    publicSiteName?: string;
  },
) {
  const auth = createOwnerAuth(input.auth);
  return createDashboardApp({
    ...input,
    publicOrigin: new URL(input.mcpServerUrl).origin,
    context: {
      app: createHeadlessApp({ ...input, auth, syncProviderLocation }),
      getSession: auth.getSession,
      publicResources: publishedResources({
        resources: input.publicResourcesService,
        ownerId: input.publicOwnerId,
      }),
      pagePreview: ownerPagePreview({ auth, resources: input.publicResourcesService }),
      ownerRegistration: input.ownerRegistrationService,
    },
  });
}
