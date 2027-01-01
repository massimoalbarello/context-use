import { ZipWriter } from '@zip.js/zip.js';

export const MAX_ARCHIVE_BYTES = 1_073_741_824;

export async function writeWorkspaceZip({
  path,
  name,
  database,
  files,
}: {
  name: string;
  path: string;
  database: Blob;
  files: AsyncIterable<{ path: string; file: Blob }>;
}) {
  const sink = Bun.file(path).writer();
  let bytes = 0;
  const output = new WritableStream<Uint8Array>({
    async write(chunk) {
      bytes += chunk.byteLength;
      if (bytes >= MAX_ARCHIVE_BYTES) {
        throw new Error('The workspace ZIP must be smaller than 1 GiB.');
      }
      sink.write(chunk);
      await sink.flush();
    },
  });
  const zip = new ZipWriter(output, { useWebWorkers: false, level: 0 });
  try {
    await zip.add(name, database.stream());
    for await (const entry of files) {
      await zip.add(entry.path, entry.file.stream());
    }
    await zip.close();
  } finally {
    await sink.end();
  }
}
