import { resolve } from 'node:path';
import { readAssets } from '@context-use/context-use/embedded-files';

declare const PUBLIC_FRONTEND_DIR_NAME: string;

type FrontendAssetsMap = Map<string, Blob>;

export interface FrontendAssetsRepositoryContract {
  list(): FrontendAssetsMap;
}

export class FrontendAssetsRepository implements FrontendAssetsRepositoryContract {
  private assets: FrontendAssetsMap | null = null;

  list(): FrontendAssetsMap {
    if (this.assets) {
      return this.assets;
    }
    return this.loadAssets();
  }

  private loadAssets(): FrontendAssetsMap {
    const assets: FrontendAssetsMap = new Map();
    const folderName =
      typeof PUBLIC_FRONTEND_DIR_NAME === 'undefined' ? 'public' : PUBLIC_FRONTEND_DIR_NAME;
    for (const [path, file] of readAssets({ folderName, folder: resolve(folderName) })) {
      assets.set(`/${path}`, file);
    }

    this.assets = assets;
    return assets;
  }
}
