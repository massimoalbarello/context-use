import { getContextUseBuildOptions } from '@context-use/context-use/build';
import { faceRecognitionBuild } from '@context-use/context-use/face-recognition/build';

for (const { entry, outfile, faceRecognition } of [
  { entry: './main.ts', outfile: './host' },
  { entry: './custom.ts', outfile: './host-custom' },
  {
    entry: './with-faces.ts',
    outfile: './host-with-faces',
    faceRecognition: faceRecognitionBuild({ target: 'host' }),
  },
]) {
  const build = await getContextUseBuildOptions({ faceRecognition });
  try {
    const result = await Bun.build({
      entrypoints: [entry],
      compile: { outfile, assets: build.assets },
      target: 'bun',
      plugins: build.plugins,
      external: build.external,
      splitting: true,
      metafile: true,
    });
    if (!result.success || !result.metafile) {
      throw new AggregateError(result.logs, 'Host compilation failed');
    }
    await Bun.write(`${outfile}.inputs.json`, JSON.stringify(Object.keys(result.metafile.inputs)));
  } finally {
    await build.dispose();
  }
}
