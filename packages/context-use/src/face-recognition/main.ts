import { join } from 'node:path';
import { createSynchronousSqliteDatabase } from '#backend/db/client.ts';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import type { FaceAnalyzer } from '#backend/lib/face-analysis/analyzer.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { FacesRepository } from '#backend/repositories/faces/repository.ts';
import { createFaceRecognitionRoutes } from '#backend/routes/face-recognition.ts';
import { AssetFacesService } from '#backend/services/assets/faces.ts';

export type { FaceAnalyzer } from '#backend/lib/face-analysis/analyzer.ts';

type Dependencies = Pick<
  ConstructorParameters<typeof AssetFacesService>[0],
  'assets' | 'entities' | 'storage'
> & { dataDirectory: string };

/** Create one analyzer per host. No local engine, model downloads or native build are required. */
export function customFaceRecognition(
  createAnalyzer: (input: { dataDirectory: string }) => FaceAnalyzer,
) {
  return async ({ dataDirectory, assets, entities, storage }: Dependencies) => {
    await using resources = new AsyncDisposableStack();
    const database = resources.use(createSynchronousSqliteDatabase({ dataFolder: dataDirectory }));
    const crops = new LocalStorage(join(dataDirectory, 'face-crops'));
    const analyzer = createAnalyzer({ dataDirectory });
    resources.defer(() => analyzer.close?.());
    const faces = new AssetFacesService({
      repository: new FacesRepository(database),
      assets,
      entities,
      storage,
      crops,
      analyzer,
    });
    resources.defer(() => faces.close());
    const active = resources.move();
    return {
      onAssetSaved: () => faces.notifyAssetSaved(),
      onPersonPortraitAvailable: (input: Parameters<AssetFacesService['preparePortrait']>[0]) =>
        faces.preparePortrait(input),
      routes: (auth: Auth) => createFaceRecognitionRoutes({ auth, faces }),
      start: () => faces.startProcessing(),
      close: () => active.disposeAsync(),
    };
  };
}
