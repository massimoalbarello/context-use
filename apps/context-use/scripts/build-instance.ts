import { join } from 'node:path';
import { getContextUseBuildOptions } from '@context-use/headless/build';
import { faceEngineDirectory } from '../backend/scripts/shared/build-assets';
import { BACKEND_BUILD_TARGET } from '../backend/scripts/shared/build-target';

const output = join(import.meta.dir, '../dist');
const build = await getContextUseBuildOptions({
  faceAnalyzerPath: join(faceEngineDirectory({ host: !BACKEND_BUILD_TARGET }), 'face-analyzer'),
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
