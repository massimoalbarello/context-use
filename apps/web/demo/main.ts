import { openEmbeddedDemo } from '@repo/context-use-demo';
import { loadEnv } from '../server/env.ts';
import { FrontendAssetsRepository } from '../server/frontend-assets/repository.ts';
import { FrontendAssetsService } from '../server/frontend-assets/service.ts';

const { BASE_URL } = loadEnv({
  environment: { BASE_URL: process.env.BASE_URL, NIBRUN_HOSTNAME: process.env.NIBRUN_HOSTNAME },
});
const demo = await openEmbeddedDemo({
  publicUrl: BASE_URL,
  frontendAssetsService: new FrontendAssetsService(new FrontendAssetsRepository()),
});
try {
  const server = Bun.serve({
    hostname: '0.0.0.0',
    port: process.env.PORT ?? '3000',
    fetch: demo.fetch,
  });
  console.log(`Public read-only Steve Jobs demo listening on ${server.url.origin}`);
  async function stop() {
    await server.stop(true);
    await demo.close();
    process.exit(0);
  }
  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());
} catch (error) {
  await demo.close();
  throw error;
}
