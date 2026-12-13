import { join } from 'node:path';
import { getContextUseBuildOptions } from '@context-use/context-use/build';
import { faceRecognitionBuild } from '@context-use/context-use/face-recognition/build';
import { openSyncBuild } from '@context-use/context-use/open-sync/build';
import { BACKEND_BUILD_TARGET } from '@repo/build-tools/build-target';

const output = join(import.meta.dir, '../dist');
const build = await getContextUseBuildOptions({
  sync: openSyncBuild,
  faceRecognition: faceRecognitionBuild({ target: BACKEND_BUILD_TARGET ?? 'host' }),
});
try {
  const result = await Bun.build({
    external: build.external,
    plugins: build.plugins,
    entrypoints: [join(import.meta.dir, '../server/entrypoint.ts')],
    compile: {
      outfile: join(output, 'context-use'),
      execArgv: ['--smol'],
      ...(BACKEND_BUILD_TARGET ? { target: BACKEND_BUILD_TARGET } : {}),
      assets: [join(output, 'instance/public'), ...build.assets],
    },
    splitting: true,
    bytecode: true,
    format: 'esm',
    naming: { asset: '[dir]/[name].[ext]' },
    define: {
      PUBLIC_FRONTEND_DIR_NAME: JSON.stringify('public'),
    },
    minify: { whitespace: true, syntax: true },
    target: 'bun',
  });
  if (!result.success) {
    throw new AggregateError(result.logs, 'Context Use compilation failed');
  }
  console.log(`Built ${join(output, 'context-use')}`);
} finally {
  await build.dispose();
}
