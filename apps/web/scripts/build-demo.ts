import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { getContextUseBuildOptions } from '@context-use/context-use/build';
import { openSyncBuild } from '@context-use/context-use/open-sync/build';
import { BACKEND_BUILD_TARGET } from '@repo/build-tools/build-target';
import { buildDemoSnapshot } from '@repo/context-use-demo/seed';

const output = join(import.meta.dir, '../dist');
const snapshot = join(output, 'demo/demo-seed');
const frontend = join(output, 'demo/public');
await rm(snapshot, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const syncBuild = await getContextUseBuildOptions({ sync: openSyncBuild });
try {
  await buildDemoSnapshot({
    dataFolder: snapshot,
    cacheDirectory: join(output, '../demo/.cache/faces'),
  });
  const result = await Bun.build({
    external: syncBuild.external,
    plugins: syncBuild.plugins,
    entrypoints: [join(import.meta.dir, '../demo/main.ts')],
    compile: {
      outfile: join(output, 'context-use-demo'),
      ...(BACKEND_BUILD_TARGET ? { target: BACKEND_BUILD_TARGET } : {}),
      assets: [frontend, snapshot, ...syncBuild.assets],
    },
    bytecode: true,
    format: 'esm',
    naming: { asset: '[dir]/[name].[ext]' },
    define: { PUBLIC_FRONTEND_DIR_NAME: JSON.stringify('public') },
    minify: { whitespace: true, syntax: true },
    target: 'bun',
  });
  if (!result.success) {
    throw new AggregateError(result.logs, 'Demo compilation failed');
  }
  console.log(`Built ${join(output, 'context-use-demo')}`);
} finally {
  await syncBuild.dispose();
  await rm(snapshot, { recursive: true, force: true });
}
