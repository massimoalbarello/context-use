import { open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

export function cloudOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.href !== `${url.origin}/`) {
    throw new Error('Enter the HTTPS address of your Context Use instance.');
  }
  return url.origin;
}

export function checkPairingTarget({ connection, origin }) {
  if (connection && (connection.state === 'deploying' || connection.origin !== origin)) {
    throw new Error('Connect to the original cloud instance.');
  }
}

const origin = z.string().refine((value) => cloudOrigin(value) === value);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const setupCode = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const localWorkspaceId = z.uuid().optional();
const connectionSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('deploying'),
    localWorkspaceId,
    name: z.string().min(1),
    ownerId: id,
    setupCode,
    digest,
    app: z.object({ id, origin }).optional(),
    artifactId: id.optional(),
    importId: id.optional(),
    deploymentId: id.optional(),
  }),
  z.strictObject({ state: z.literal('pairing'), localWorkspaceId, origin, setupCode, digest }),
  z.strictObject({ state: z.literal('connected'), localWorkspaceId, origin }),
]);

export async function loadConnection(directory) {
  try {
    const value = JSON.parse(await readFile(join(directory, 'connection.json'), 'utf8'));
    const result = connectionSchema.safeParse(value);
    if (!result.success) {
      throw new Error('Invalid connection state');
    }
    return result.data;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

export async function saveConnection({ directory, connection }) {
  connectionSchema.parse(connection);
  const path = join(directory, 'connection.json');
  const privateMode = 0o600;
  const file = await open(`${path}.partial`, 'w', privateMode);
  try {
    await file.writeFile(JSON.stringify(connection));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(`${path}.partial`, path);
  if (process.platform !== 'win32') {
    const parent = await open(directory, 'r');
    try {
      await parent.sync();
    } finally {
      await parent.close();
    }
  }
}
