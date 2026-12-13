import type { Storage } from './storage.ts';

export class FileVerificationError extends Error {}

/** Read the exact immutable file selected by a repository, never its latest replacement. */
export async function readVerifiedBytes({
  storage,
  storageKey,
  contentHash,
  sizeBytes,
  label,
}: {
  storage: Storage;
  storageKey: string;
  contentHash: string;
  sizeBytes: number;
  label: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  if (!(await storage.exists(storageKey))) {
    throw new FileVerificationError(`${label} is missing`);
  }
  const bytes = new Uint8Array(await storage.file(storageKey).arrayBuffer());
  if (bytes.byteLength !== sizeBytes) {
    throw new FileVerificationError(`${label} failed its integrity check (size mismatch)`);
  }
  if (Bun.SHA256.hash(bytes, 'hex') !== contentHash) {
    throw new FileVerificationError(`${label} failed its integrity check (SHA-256 mismatch)`);
  }
  return bytes;
}

export async function readVerifiedText(
  input: Parameters<typeof readVerifiedBytes>[0],
): Promise<string> {
  return new TextDecoder().decode(await readVerifiedBytes(input));
}
