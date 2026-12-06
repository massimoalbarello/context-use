#!/usr/bin/env bun
import { createContextUse, maxRequestBodySize } from '@context-use/context-use';
import { runContextUseCron } from '@context-use/context-use/cron';
import { Elysia } from 'elysia';

if (await runContextUseCron()) {
  process.exit(0);
}
const context = await createContextUse({
  dataDirectory: './data',
  publicUrl: new URL('http://localhost'),
  authPages: { login: '/login', consent: '/approve' },
  syncProviderLocation: ({ providerId }) => `/connections/${providerId}`,
});
const host = new Elysia()
  .get('/', () => 'External host')
  .get('/robots.txt', () => 'User-agent: *\nAllow: /\n')
  .use(context.app)
  .onStop(context.close)
  .listen({ hostname: '127.0.0.1', port: 0, maxRequestBodySize });
console.log(`listening on ${host.server!.url.origin}`);
process.once('SIGTERM', () => {
  void host.stop();
});
