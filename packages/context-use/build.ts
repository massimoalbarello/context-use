import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrationDirectory } from './scripts/shared/build-assets.ts';
import { MIGRATION_ASSET_FOLDER } from './src/lib/embedded-folders.ts';

type BuildOptions = {
  /** Pass openSyncBuild from @context-use/context-use/open-sync/build for sync-enabled hosts. */
  sync?: () => Promise<{
    assets: string[];
    external: string[];
    plugins: Bun.BunPlugin[];
    dispose(): Promise<void>;
  }>;
  /** Use faceRecognitionBuild() from @context-use/context-use/face-recognition/build for local inference. */
  faceRecognition?: (input: { directory: string }) => Promise<string>;
};

/** Pass plugins and external to Bun.build, and assets to compile.assets.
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
    if (options.faceRecognition) {
      assets.push(await options.faceRecognition({ directory }));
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
