import { expect, test } from 'bun:test';
import { mkdtemp, open, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalStorage } from '#backend/lib/storage/client.ts';

test('a retry publishes a complete file without modifying an open reader or leaving partial files', async () => {
  const dataFolder = await mkdtemp(join(tmpdir(), 'object-write-'));
  try {
    const storage = createLocalStorage({ dataFolder });
    const key = 'owner/imports/revision.md';
    const directory = join(dataFolder, 'objects/owner/imports');
    await storage.write(key, new Blob(['first']));
    await using reader = await open(join(directory, 'revision.md'), 'r');
    await expect(storage.write(key, Bun.file(join(dataFolder, 'missing')))).rejects.toThrow();
    expect(await storage.file(key).text()).toBe('first');
    const replacement = new Blob(['second · revision']);
    expect(await storage.write(key, replacement)).toBe(replacement.size);
    expect(await reader.readFile('utf8')).toBe('first');
    expect(await createLocalStorage({ dataFolder }).file(key).text()).toBe(
      await replacement.text(),
    );
    expect(await readdir(directory)).toEqual(['revision.md']);
  } finally {
    await rm(dataFolder, { recursive: true, force: true });
  }
});
