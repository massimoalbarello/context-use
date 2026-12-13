import { copyFile, cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareFaceAnalyzer } from './scripts/build-faces.ts';
import { migrationDirectory } from './scripts/shared/build-assets.ts';
import { FACE_ENGINE_ASSET_FOLDER, MIGRATION_ASSET_FOLDER } from './src/lib/embedded-folders.ts';

type BuildOptions = {
  /** Pass openSyncBuild from @context-use/context-use/open-sync/build for sync-enabled hosts. */
  sync?: () => Promise<{
    assets: string[];
    external: string[];
    plugins: Bun.BunPlugin[];
    dispose(): Promise<void>;
  }>;
} & (
  | { faceRecognition?: { target: 'host' | Bun.Build.CompileTarget }; faceAnalyzerPath?: never }
  | { faceAnalyzerPath?: string; faceRecognition?: never }
);

/** Pass plugins and external to Bun.build, and assets to compile.assets.
 * Set faceRecognition.target to 'host' or a Bun Linux x64 target to bundle the native analyzer.
 * Supply faceAnalyzerPath to bundle an existing executable.
 * Await dispose() after compilation to release the staged files.
 */
export async function getContextUseBuildOptions(options: BuildOptions = {}) {
  const resources = new AsyncDisposableStack();
  try {
    const sync = await options.sync?.();
    if (sync) {
      resources.defer(() => sync.dispose());
    }
    const directory = await mkdtemp(join(tmpdir(), 'context-use-build-'));
    resources.defer(() => rm(directory, { recursive: true, force: true }));
    const migrations = join(directory, MIGRATION_ASSET_FOLDER);
    await cp(migrationDirectory, migrations, { recursive: true });
    const assets = [...(sync?.assets ?? []), migrations];
    const faceAnalyzerPath = options.faceRecognition
      ? await prepareFaceAnalyzer(options.faceRecognition.target)
      : options.faceAnalyzerPath;
    if (faceAnalyzerPath) {
      const engine = join(directory, FACE_ENGINE_ASSET_FOLDER);
      await mkdir(engine);
      await copyFile(faceAnalyzerPath, join(engine, 'face-analyzer'));
      assets.push(engine);
    }
    return {
      assets,
      external: sync?.external ?? [],
      plugins: sync?.plugins ?? [],
      dispose: () => resources.disposeAsync(),
    };
  } catch (error) {
    await resources.disposeAsync();
    throw error;
  }
}
