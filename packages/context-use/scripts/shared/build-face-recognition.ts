import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { FACE_ENGINE_ASSET_FOLDER } from '../../src/lib/embedded-folders.ts';
import { prepareFaceAnalyzer } from '../build-faces.ts';

type BuildOptions =
  | { target: 'host' | Bun.Build.CompileTarget; faceAnalyzerPath?: never }
  | { faceAnalyzerPath: string; target?: never };

/** Bundle the local engine for this computer, a Bun Linux x64 target, or an existing executable.
 * The local analyzer fetches weights only when the running host needs them.
 */
export function faceRecognitionBuild(options: BuildOptions) {
  return async ({ directory }: { directory: string }) => {
    const binary = options.faceAnalyzerPath ?? (await prepareFaceAnalyzer(options.target));
    const engine = join(directory, FACE_ENGINE_ASSET_FOLDER);
    await mkdir(engine);
    await copyFile(binary, join(engine, 'face-analyzer'));
    return engine;
  };
}
