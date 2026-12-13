import { createHeadlessApp } from '#backend/app.ts';
import { createOwnerAuth } from '#backend/lib/auth/owner-auth.ts';
import { createFaceRecognitionRoutes } from '#backend/routes/face-recognition.ts';
import { createSyncRoutes } from '#backend/routes/syncs.ts';
import { createDashboardApp } from '../../../apps/context-use/server/app.ts';
import { syncProviderLocation } from '../../../apps/context-use/server/locations.ts';
import { dashboardPublicSite } from '../../../apps/context-use/server/public/renderer.ts';
import {
  unusedAssetFacesService,
  unusedCollectionsService,
} from '../../../packages/context-use/test/support/app.ts';

type Headless = Parameters<typeof createHeadlessApp>[0];
type Dashboard = Parameters<typeof createDashboardApp>[0];
export function createApp(
  input: Omit<Headless, 'publicSite' | 'collectionsService'> & {
    collectionsService?: Headless['collectionsService'];
    faces?: Parameters<typeof createFaceRecognitionRoutes>[0]['faces'];
    managedSyncsService: Parameters<typeof createSyncRoutes>[0]['syncs'];
    syncFetch: Parameters<typeof createSyncRoutes>[0]['fetch'];
    frontendAssetsService: Dashboard['frontendAssetsService'];
    publicOwnerId: string;
    publicSiteName?: string;
  },
) {
  const auth = createOwnerAuth(input.auth);
  const app = createHeadlessApp({
    collectionsService: unusedCollectionsService,
    ...input,
    auth,
    publicSite: {
      publicOrigin: new URL(input.mcpServerUrl).origin,
      siteName: input.publicSiteName,
      ...dashboardPublicSite,
      publicOwnerId: input.publicOwnerId,
    },
  });
  app.use(createFaceRecognitionRoutes({ auth, faces: input.faces ?? unusedAssetFacesService }));
  app.use(
    createSyncRoutes({
      auth,
      syncProviderLocation,
      syncs: input.managedSyncsService,
      fetch: input.syncFetch,
    }),
  );
  return createDashboardApp({
    frontendAssetsService: input.frontendAssetsService,
    context: {
      app,
      getSession: auth.getSession,
      ownerRegistration: input.ownerRegistrationService,
    },
  });
}
