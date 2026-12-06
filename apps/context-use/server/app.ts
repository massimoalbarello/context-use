import type { ContextUse } from '@context-use/headless';
import { Elysia } from 'elysia';
import { elysiaErrorHandler } from '#backend/lib/errors.ts';
import type { FrontendAssetsServiceContract } from './frontend-assets/service.ts';
import { createPublicController } from './public/controller.ts';
import { createPagePublicationPreviewController } from './publication-preview.ts';
import {
  createEntryController,
  createFrontendAssetsController,
  createFrontendFallbackController,
} from './routes.ts';

export function createDashboardApp(input: {
  context: Omit<ContextUse, 'close'>;
  frontendAssetsService: FrontendAssetsServiceContract;
  publicOrigin: string;
  publicSiteName?: string;
}) {
  const { context, frontendAssetsService, publicOrigin, publicSiteName } = input;
  const auth = { getSession: context.getSession };
  return new Elysia()
    .use(createFrontendAssetsController({ frontendAssetsService }))
    .onError(elysiaErrorHandler)
    .use(context.app)
    .use(createEntryController({ auth, ownerRegistrationService: context.ownerRegistration }))
    .use(
      createPublicController({
        publicResourcesService: context.publicResources,
        publicOrigin,
        siteName: publicSiteName,
      }),
    )
    .group('/api', (api) =>
      api.use(
        createPagePublicationPreviewController({
          pagePreview: context.pagePreview,
          publicSiteName,
        }),
      ),
    )
    .use(createFrontendFallbackController({ frontendAssetsService }));
}

export type DashboardApp = ReturnType<typeof createDashboardApp>;
