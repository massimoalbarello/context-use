import { copyFile, cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrationDirectory } from './scripts/shared/build-assets.ts';
import { prepareSyncBuild } from './scripts/shared/build-sync.ts';
import { FACE_ENGINE_ASSET_FOLDER, MIGRATION_ASSET_FOLDER } from './src/lib/embedded-folders.ts';

/** Pass plugins and external to Bun.build, and assets to compile.assets.
 * Await dispose() after compilation to release the staged files.
 */
export async function getContextUseBuildOptions(options: { faceAnalyzerPath?: string } = {}) {
  const resources = new AsyncDisposableStack();
  try {
    const sync = await prepareSyncBuild();
    resources.defer(() => sync.dispose());
    const directory = await mkdtemp(join(tmpdir(), 'context-use-build-'));
    resources.defer(() => rm(directory, { recursive: true, force: true }));
    const migrations = join(directory, MIGRATION_ASSET_FOLDER);
    await cp(migrationDirectory, migrations, { recursive: true });
    const assets = [...sync.assets, migrations];
    if (options.faceAnalyzerPath) {
      const engine = join(directory, FACE_ENGINE_ASSET_FOLDER);
      await mkdir(engine);
      await copyFile(options.faceAnalyzerPath, join(engine, 'face-analyzer'));
      assets.push(engine);
    }
    return {
      assets,
      external: sync.external,
      plugins: sync.plugins,
      dispose: () => resources.disposeAsync(),
    };
  } catch (error) {
    await resources.disposeAsync();
    throw error;
  }
}
