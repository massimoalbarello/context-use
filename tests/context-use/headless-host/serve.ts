import {
  type ContextUseOptions,
  createContextUse,
  maxRequestBodySize,
} from '@context-use/context-use';
import { Elysia } from 'elysia';

export async function serve(options: Pick<ContextUseOptions, 'faceRecognition'>) {
  const context = await createContextUse({
    ...options,
    dataDirectory: './data',
    publicUrl: new URL('http://localhost'),
    authPages: { login: '/login', consent: '/approve' },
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
}
