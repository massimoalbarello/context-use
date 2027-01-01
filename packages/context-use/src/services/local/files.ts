import type { StorageClient } from '#backend/lib/storage/storage.ts';
import type { referencedFiles } from '#backend/repositories/local/snapshot.ts';

export async function* workspaceFiles({
  storage,
  rows,
}: {
  storage: StorageClient;
  rows: Awaited<ReturnType<typeof referencedFiles>>;
}) {
  for (const row of rows) {
    const key = row.storage_key;
    if (
      key.includes('\\') ||
      key.split('/').some((part) => !part || part === '.' || part === '..')
    ) {
      throw new Error('Invalid workspace object path');
    }
    const file = storage.file(key);
    const hash = new Bun.CryptoHasher('sha256');
    for await (const chunk of file.stream()) {
      hash.update(chunk);
    }
    if (file.size !== row.size_bytes || hash.digest('hex') !== row.content_hash) {
      throw new Error('Workspace file failed its integrity check');
    }
    yield { path: `objects/${key}`, file };
  }
}
