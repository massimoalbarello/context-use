import { createContextUse, maxRequestBodySize } from '@context-use/context-use';
import { faceRecognition } from '@context-use/context-use/face-recognition';
import { openSync } from '@context-use/context-use/open-sync';
import { createDashboardApp } from './app.ts';
import { loadEnv } from './env.ts';
import { FrontendAssetsRepository } from './frontend-assets/repository.ts';
import { FrontendAssetsService } from './frontend-assets/service.ts';
import { authPages, syncProviderLocation } from './locations.ts';
import { registerMcpApp } from './mcp-app/register.ts';
import { dashboardPublicSite } from './public/renderer.ts';

const env = loadEnv();
const context = await createContextUse({
  publicUrl: env.BASE_URL,
  dataDirectory: env.DATA_FOLDER,
  authSecret: env.BETTER_AUTH_SECRET,
  ownerSetupHash: env.CONTEXT_USE_SETUP_HASH,
  nibrunHostname: env.NIBRUN_HOSTNAME,
  authPages,
  publicSite: { ...dashboardPublicSite, siteName: env.PUBLIC_SITE_NAME },
  faceRecognition: faceRecognition(),
  sync: openSync({ providerLocation: syncProviderLocation }),
  registerMcpApp,
});
try {
  const app = createDashboardApp({
    context,
    frontendAssetsService: new FrontendAssetsService(new FrontendAssetsRepository()),
  })
    .onStop(context.close)
    .listen({ port: env.PORT, hostname: '0.0.0.0', maxRequestBodySize });
  console.info(`listening on ${app.server!.url.origin}`);
  const stop = () => {
    void app.stop();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (error) {
  await context.close();
  throw error;
}
