import type { ContextUse } from '@context-use/context-use';
import { elysiaErrorHandler } from '@context-use/context-use';
import { Elysia } from 'elysia';
import type { FrontendAssetsServiceContract } from './frontend-assets/service.ts';
import {
  createEntryController,
  createFrontendAssetsController,
  createFrontendFallbackController,
} from './routes.ts';

export function createDashboardApp(input: {
  context: Omit<ContextUse, 'close'>;
  frontendAssetsService: FrontendAssetsServiceContract;
}) {
  const { context, frontendAssetsService } = input;
  const auth = { getSession: context.getSession };
  return new Elysia()
    .use(createFrontendAssetsController({ frontendAssetsService }))
    .onError(elysiaErrorHandler)
    .use(context.app)
    .use(createEntryController({ auth, ownerRegistrationService: context.ownerRegistration }))
    .use(createFrontendFallbackController({ frontendAssetsService }));
}
