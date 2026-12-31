import { open, rename, rm } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { BadRequestError } from '#backend/lib/errors.ts';
import { ensureDir } from '#backend/lib/filesystem.ts';
import type { Storage } from '#backend/lib/storage/storage.ts';

export class LocalStorage implements Storage {
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
    ensureDir(this.root);
  }

  // biome-ignore lint/complexity/useMaxParams: mirrors `Bun.S3Client.write`
  async write(key: string, data: Blob): Promise<number> {
    const target = this.pathOf(key);
    ensureDir(dirname(target));
    const partial = `${target}.${crypto.randomUUID()}.partial`;
    try {
      await writePartial({ partial, data });
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    if (process.platform !== 'win32') {
      await this.syncDirectories(dirname(target));
    }
    return data.size;
  }

  file(key: string): Blob {
    return Bun.file(this.pathOf(key));
  }

  exists(key: string): Promise<boolean> {
    return Bun.file(this.pathOf(key)).exists();
  }

  size(key: string): Promise<number> {
    return Promise.resolve(Bun.file(this.pathOf(key)).size);
  }

  delete(key: string): Promise<void> {
    return Bun.file(this.pathOf(key)).delete();
  }

  // The rename and newly created directories must survive a VM stop too.
  private async syncDirectories(directory: string) {
    const dataFolder = dirname(this.root);
    for (let dir = directory; ; dir = dirname(dir)) {
      await using handle = await open(dir, 'r');
      await handle.sync();
      if (dir === dataFolder) {
        return;
      }
    }
  }

  private pathOf(key: string): string {
    const path = resolve(this.root, key);
    if (!path.startsWith(this.root + sep)) {
      throw new BadRequestError('Invalid storage key');
    }
    return path;
  }
}

async function writePartial({ partial, data }: { partial: string; data: Blob }) {
  await using file = await open(partial, 'wx');
  if ((await Bun.write(Bun.file(file.fd), data)) !== data.size) {
    throw new Error('Incomplete file write');
  }
  // A successful read-back can still come from the guest's page cache.
  // Flush the bytes before SQLite can commit a reference to the file.
  await file.sync();
}
