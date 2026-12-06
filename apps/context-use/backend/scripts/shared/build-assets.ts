import { join, resolve } from 'node:path';

const backend = resolve(import.meta.dir, '../..');

export function faceEngineDirectory({ host }: { host: boolean }) {
  return join(backend, '.cache', host ? 'face-engine-host' : 'face-engine-linux');
}
