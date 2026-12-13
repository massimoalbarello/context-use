import { expect, test } from 'bun:test';
import { chmod, cp, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startBinary } from '@repo/build-tools/binary-check';
import { StatusMap } from 'elysia';
import { testPasskey } from '../../packages/context-use/test/support/test-passkey.ts';
import { prepareContextUseComparison } from '../../scripts/publish-context-use.ts';

// A clean installation compiles OpenCV before building the host.
const TEST_TIMEOUT_MS = 900_000;
const MODEL_POLL_INTERVAL_MS = 200;
const MODEL_CHECK_TIMEOUT_MS = 90_000;
const EXECUTABLE_MODE = 0o755;
const origin = 'http://localhost';

function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

test('a new beta number alone leaves the packed contents identical to the previous release', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'cu-beta-'));
  const source = join(temporary, 'source');
  const comparison = join(temporary, 'comparison');
  try {
    await mkdir(source);
    await mkdir(comparison);
    const manifest = {
      name: 'release-fixture',
      version: '0.1.0-beta.1',
      dependencies: { zod: '4', negotiator: '1' },
    };
    await Bun.write(join(source, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    const previous = join(temporary, 'previous.tgz');
    await Bun.$`bun pm pack --filename ${previous} --quiet`.cwd(source).quiet();
    await Bun.$`bun pm pkg set version=0.1.0-beta.2`.cwd(source).quiet();
    const candidate = join(temporary, 'candidate.tgz');
    await Bun.$`bun pm pack --filename ${candidate} --quiet`.cwd(source).quiet();
    prepareContextUseComparison({
      artifactPath: candidate,
      directory: comparison,
      version: manifest.version,
    });
    const diff =
      await Bun.$`npm diff --diff ${previous} --diff ${comparison} --diff-name-only --ignore-scripts`
        .cwd(temporary)
        .text();
    expect(diff.trim()).toBe('');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test(
  'the packed library supports a DOM-only frontend and a persistent Bun host without Open Sync',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'cu-pkg-'));
    const source = join(directory, 'source');
    const runtime = join(directory, 'runtime');
    try {
      await mkdir(runtime);
      await cp(join(import.meta.dir, 'headless-host'), source, { recursive: true });
      const tarball = join(source, 'headless.tgz');
      if (process.env.CONTEXT_USE_TARBALL) {
        await cp(process.env.CONTEXT_USE_TARBALL, tarball);
      } else {
        await Bun.$`bun pm pack --filename ${tarball} --quiet`
          .cwd(join(import.meta.dir, '../../packages/context-use'))
          .quiet();
      }

      const browser = join(directory, 'browser');
      await cp(join(import.meta.dir, 'browser-client'), browser, { recursive: true });
      await Bun.$`bun install --registry https://registry.npmjs.org`.cwd(browser).quiet();
      await Bun.$`bun run --bun tsc -p tsconfig.json`.cwd(browser).quiet();
      await Bun.$`bun build app.ts --target browser --outdir dist`.cwd(browser).quiet();

      await Bun.write(
        join(source, 'package.json'),
        JSON.stringify({
          private: true,
          type: 'module',
          devDependencies: { typescript: '^7.0.2', '@types/bun': '^1.4.0' },
          dependencies: { '@context-use/context-use': 'file:./headless.tgz', elysia: '^1.4.30' },
        }),
      );
      await Bun.$`bun install --registry https://registry.npmjs.org`.cwd(source).quiet();
      const lock = Bun.JSONC.parse(await Bun.file(join(source, 'bun.lock')).text()) as {
        packages: Record<string, unknown>;
      };
      expect(lock.packages).not.toHaveProperty('@context-use/open-sync');
      expect(lock.packages).not.toHaveProperty('@oomol-lab/open-connector');
      await Bun.$`bun run --bun tsc --noEmit --strict --skipLibCheck --module preserve --target esnext --allowImportingTsExtensions main.ts build.ts`
        .cwd(source)
        .quiet();
      const entry = join(source, 'main.ts');
      await chmod(entry, EXECUTABLE_MODE);
      let cookie: string;
      let path: string;
      let publicPath: string;
      const device = testPasskey('localhost');
      const markdown = '# An external host\n\nA page saved by the owner.';
      {
        await using host = await startBinary({ executable: entry, cwd: runtime });
        expect(await readdir(join(runtime, 'data'))).not.toContain('open-sync');
        for (const path of ['/api/syncs/managed', '/api/open-sync/oauth/callback']) {
          expect((await host.request({ path })).status).toBe(StatusMap['Not Found']);
        }
        const spec = await (await host.request({ path: '/openapi/json' })).json();
        expect(spec.paths['/api/records'].post).toBeDefined();
        expect(
          Object.keys(spec.paths).filter((path) => /^\/api\/(open-sync|syncs)\//.test(path)),
        ).toEqual([]);
        expect(await (await host.request({ path: '/' })).text()).toBe('External host');
        expect(await (await host.request({ path: '/robots.txt' })).text()).toBe(
          'User-agent: *\nAllow: /\n',
        );
        expect((await host.request({ path: '/sitemap.xml' })).status).toBe(StatusMap['Not Found']);
        const guide = await host.request({ path: '/llms.txt' });
        expect(guide.status).toBe(StatusMap.OK);
        const guideText = await guide.text();
        expect(guideText).toContain('/public/directory');
        expect(guideText).not.toContain('/sitemap.xml');
        const homepage = await host.request({ path: '/public' });
        expect(homepage.headers.get('content-type')).toContain('text/markdown');
        expect(await homepage.text()).toContain('[Browse public content](/public/directory)');
        expect((await host.request({ path: '/public/directory' })).status).toBe(StatusMap.OK);
        expect((await host.request({ path: '/public/entities/unknown' })).status).toBe(
          StatusMap['Not Found'],
        );
        expect((await host.request({ path: '/app/login' })).status).toBe(StatusMap['Not Found']);
        expect((await host.request({ path: '/api/pages' })).status).toBe(StatusMap.Unauthorized);
        const options = await host.request({ path: '/api/auth/passkey/generate-register-options' });
        const { challenge } = await options.json();
        const registration = await host.request({
          path: '/api/auth/passkey/verify-registration',
          method: 'POST',
          headers: { origin, cookie: cookies(options), 'content-type': 'application/json' },
          body: JSON.stringify({
            response: device.registration({ origin, challenge }),
            createSession: true,
          }),
        });
        expect(registration.status).toBe(StatusMap.OK);
        cookie = cookies(registration);
        const key = await host.request({
          path: '/api/api-keys',
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Host', changeMessage: 'Allow record imports' }),
        });
        expect(key.status).toBe(StatusMap.Created);
        const record = await host.request({
          path: '/api/records',
          method: 'POST',
          headers: {
            authorization: `Bearer ${(await key.json()).apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            changeMessage: 'Import a record',
            source: { provider: 'external', kind: 'note', id: '1' },
            title: 'External note',
            body: 'Imported by the host.',
          }),
        });
        expect(record.status).toBe(StatusMap.OK);
        expect((await record.json()).state).toBe('created');
        const created = await host.request({
          path: '/api/pages',
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ markdown, changeMessage: 'Save a page from the host' }),
        });
        expect(created.status).toBe(StatusMap.Created);
        const { readableId } = await created.json();
        path = `/api/pages/${readableId}`;
        const revision = await host.request({ path: `${path}/revisions/1`, headers: { cookie } });
        expect(revision.status).toBe(StatusMap.OK);
        expect((await revision.json()).markdown).toBe(markdown);
        const previewPath = `${path}/revisions/1/publication-preview`;
        const anonymous = await host.request({ path: previewPath });
        expect(anonymous.status, await anonymous.text()).toBe(StatusMap.Unauthorized);
        const preview = await host.request({ path: previewPath, headers: { cookie } });
        expect(preview.status, await preview.clone().text()).toBe(StatusMap.OK);
        const projected = await preview.json();
        expect(projected.markdown.trim()).toBe(markdown);
        expect(projected.html).toBeUndefined();
        const approve = await host.request({
          path: '/api/publications/approvals',
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify({
            resourceType: 'page',
            action: 'publish',
            readableId,
            revisionNumber: 1,
          }),
        });
        expect(approve.status).toBe(StatusMap.OK);
        const approval = await approve.json();
        const complete = await host.request({
          path: `/api/publications/approvals/${approval.approvalId}/complete`,
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify({
            assertion: device.authentication({ origin, challenge: approval.options.challenge }),
          }),
        });
        expect(complete.status).toBe(StatusMap.OK);
        const directory = await (await host.request({ path: '/public/directory' })).text();
        publicPath = directory.match(/\[An external host\]\(([^)]+)\)/)?.[1] ?? '';
        expect(publicPath).toBeTruthy();
        await host.stop();
      }
      await Bun.$`bun run build.ts`.cwd(source).quiet();
      const executable = join(runtime, 'host');
      await cp(join(source, 'host'), executable);
      await rm(source, { recursive: true });
      // An existing sync store must not enable sync or be opened by the host.
      const syncDirectory = join(runtime, 'data/open-sync');
      await mkdir(syncDirectory);
      const syncDatabase = Bun.file(join(syncDirectory, 'sync.db'));
      await Bun.write(syncDatabase, 'opaque sync state');
      await using binary = await startBinary({
        executable,
        cwd: runtime,
        env: { XDG_CACHE_HOME: join(runtime, 'empty-cache') },
      });
      expect((await binary.request({ path })).status).toBe(StatusMap.Unauthorized);
      expect(await readdir(syncDirectory)).toEqual(['sync.db']);
      expect(await syncDatabase.text()).toBe('opaque sync state');
      expect((await binary.request({ path: '/api/syncs/managed' })).status).toBe(
        StatusMap['Not Found'],
      );
      const records = await binary.request({ path: '/api/records', headers: { cookie } });
      expect(records.status).toBe(StatusMap.OK);
      expect((await records.json()).items[0].title).toBe('External note');
      const published = await binary.request({ path: publicPath });
      expect(published.headers.get('content-type')).toContain('text/markdown');
      expect((await published.text()).trim()).toBe(markdown);
      const restored = await binary.request({ path, headers: { cookie } });
      expect(restored.status).toBe(StatusMap.OK);
      expect((await restored.json()).markdown).toBe(markdown);
      expect((await binary.request({ path: '/mcp', method: 'POST' })).status).toBe(
        StatusMap.Unauthorized,
      );
      const check = await binary.request({
        path: '/api/face-recognition/model/check',
        method: 'POST',
        headers: { origin, cookie },
      });
      expect(check.status).toBe(StatusMap.OK);
      const deadline = AbortSignal.timeout(MODEL_CHECK_TIMEOUT_MS);
      for (;;) {
        deadline.throwIfAborted();
        const status = await binary.request({
          path: '/api/face-recognition/processing',
          headers: { cookie },
        });
        expect(status.status).toBe(StatusMap.OK);
        const { model } = await status.json();
        expect(model.error).toBeNull();
        if (model.state === 'ready') {
          expect(model.downloaded).toBe(true);
          break;
        }
        await Bun.sleep(MODEL_POLL_INTERVAL_MS);
      }
      await binary.stop();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
  TEST_TIMEOUT_MS,
);
