import { expect, test } from 'bun:test';
import { chmod, cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startBinary } from '@repo/build-tools/binary-check';
import { StatusMap } from 'elysia';
import { testPasskey } from '../backend/test/support/test-passkey.ts';

const TEST_TIMEOUT_MS = 180_000;
const EXECUTABLE_MODE = 0o755;
const origin = 'http://localhost';

function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

test(
  'an external Bun host can persist private context and reopen it as a standalone binary',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'cu-pkg-'));
    const source = join(directory, 'source');
    const runtime = join(directory, 'runtime');
    try {
      await mkdir(runtime);
      await cp(join(import.meta.dir, 'headless-host'), source, { recursive: true });
      const packageDirectory = join(import.meta.dir, '../backend');
      await Bun.$`bun pm pack --filename ${join(source, 'headless.tgz')} --quiet`
        .cwd(packageDirectory)
        .quiet();
      await Bun.write(
        join(source, 'package.json'),
        JSON.stringify({
          private: true,
          type: 'module',
          devDependencies: { typescript: '^7.0.2', '@types/bun': '^1.4.0' },
          dependencies: { '@context-use/headless': 'file:./headless.tgz', elysia: '^1.4.30' },
        }),
      );
      await Bun.$`bun install --registry https://registry.npmjs.org`.cwd(source).quiet();
      await Bun.$`bun run --bun tsc --noEmit --strict --skipLibCheck --module preserve --target esnext --allowImportingTsExtensions main.ts build.ts`
        .cwd(source)
        .quiet();
      const entry = join(source, 'main.ts');
      await chmod(entry, EXECUTABLE_MODE);
      let cookie: string;
      let path: string;
      const markdown = '# An external host\n\nA page saved by the owner.';
      {
        await using host = await startBinary({ executable: entry, cwd: runtime });
        expect(await (await host.request({ path: '/' })).text()).toBe('External host');
        expect((await host.request({ path: '/app/login' })).status).toBe(StatusMap['Not Found']);
        expect((await host.request({ path: '/api/pages' })).status).toBe(StatusMap.Unauthorized);
        const options = await host.request({ path: '/api/auth/passkey/generate-register-options' });
        const { challenge } = await options.json();
        const registration = await host.request({
          path: '/api/auth/passkey/verify-registration',
          method: 'POST',
          headers: { origin, cookie: cookies(options), 'content-type': 'application/json' },
          body: JSON.stringify({
            response: testPasskey('localhost').registration({ origin, challenge }),
            createSession: true,
          }),
        });
        expect(registration.status).toBe(StatusMap.OK);
        cookie = cookies(registration);
        const created = await host.request({
          path: '/api/pages',
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ markdown, changeMessage: 'Save a page from the host' }),
        });
        expect(created.status).toBe(StatusMap.Created);
        path = `/api/pages/${(await created.json()).readableId}`;
        await host.stop();
      }
      await Bun.$`bun run build.ts`.cwd(source).quiet();
      const executable = join(runtime, 'host');
      await cp(join(source, 'host'), executable);
      await rm(source, { recursive: true });
      await using binary = await startBinary({ executable, cwd: runtime });
      expect((await binary.request({ path })).status).toBe(StatusMap.Unauthorized);
      const restored = await binary.request({ path, headers: { cookie } });
      expect(restored.status).toBe(StatusMap.OK);
      expect((await restored.json()).markdown).toBe(markdown);
      expect((await binary.request({ path: '/mcp', method: 'POST' })).status).toBe(
        StatusMap.Unauthorized,
      );
      await binary.stop();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
  TEST_TIMEOUT_MS,
);
