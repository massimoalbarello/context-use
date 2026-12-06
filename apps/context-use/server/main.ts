import { createContextUse, maxRequestBodySize } from '@context-use/headless';
import { createLogger } from '#backend/lib/logger.ts';
import { createDashboardApp } from './app.ts';
import { loadEnv } from './env.ts';
import { FrontendAssetsRepository } from './frontend-assets/repository.ts';
import { FrontendAssetsService } from './frontend-assets/service.ts';
import { authPages, syncProviderLocation } from './locations.ts';
import { registerMcpApp } from './mcp-app/register.ts';

const env = loadEnv();
const context = await createContextUse({
  publicUrl: env.BASE_URL,
  dataDirectory: env.DATA_FOLDER,
  authSecret: env.BETTER_AUTH_SECRET,
  nibrunHostname: env.NIBRUN_HOSTNAME,
  authPages,
  syncProviderLocation,
  registerMcpApp,
});
try {
  const app = createDashboardApp({
    context,
    frontendAssetsService: new FrontendAssetsService(new FrontendAssetsRepository()),
    publicOrigin: env.BASE_URL.origin,
    publicSiteName: env.PUBLIC_SITE_NAME,
  })
    .onStop(context.close)
    .listen({ port: env.PORT, hostname: '0.0.0.0', maxRequestBodySize });
  createLogger({ scope: 'main' }).info(`listening on ${app.server!.url.origin}`);
  const stop = () => {
    void app.stop();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (error) {
  await context.close();
  throw error;
}
