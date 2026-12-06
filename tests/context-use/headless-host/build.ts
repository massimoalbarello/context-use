import { getContextUseBuildOptions } from '@context-use/context-use/build';

const build = await getContextUseBuildOptions({ faceRecognition: { target: 'host' } });
try {
  const result = await Bun.build({
    entrypoints: ['./main.ts'],
    compile: { outfile: './host', assets: build.assets },
    target: 'bun',
    plugins: build.plugins,
    external: build.external,
    splitting: true,
  });
  if (!result.success) {
    throw new AggregateError(result.logs, 'Host compilation failed');
  }
} finally {
  await build.dispose();
}
