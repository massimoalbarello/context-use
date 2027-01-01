import { randomBytes } from 'node:crypto';
import { open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createLocalArchive } from '@context-use/context-use';
import { z } from 'zod';
import { cloudOrigin, loadConnection, saveConnection } from './connection.mjs';
import { id, nibrun, TIMEOUT } from './nibrun.ts';

const BINARY =
  'https://github.com/massimoalbarello/context-use/releases/download/nibrun-latest/context-use';

const POLL_INTERVAL = 2000;
const appSchema = z.object({
  id,
  name: z.string(),
  ownerId: id,
  hostnames: z.array(z.object({ kind: z.string(), hostname: z.string() })),
});
const deployment = z.object({ id, artifactId: id, state: z.string() });
type Connection = NonNullable<Awaited<ReturnType<typeof loadConnection>>>;
type Progress = Extract<Connection, { state: 'deploying' }>;

export async function deployWorkspace({
  directory,
  dataDirectory,
  localWorkspaceId,
  ...credentials
}: { directory: string; dataDirectory: string; localWorkspaceId?: string } & Parameters<
  typeof nibrun
>[0]) {
  const { api, upload } = nibrun(credentials);
  const session = z
    .object({ user: z.object({ id }) })
    .parse(await api({ path: 'auth/get-session' }));
  const ownerId = session.user.id;
  const path = join(directory, 'initial.zip');
  const prior = await loadConnection(directory);
  if (prior && (prior.state !== 'deploying' || prior.ownerId !== ownerId)) {
    throw new Error('Sign in with the account you used to start this deployment.');
  }
  const progress: Progress = prior ?? {
    ...(await prepare({ path, ownerId, dataDirectory })),
    localWorkspaceId,
  };
  const persist = () => saveConnection({ directory, connection: progress });
  if (!prior) {
    await persist();
  }
  // Names are unique per Nibrun account. Reconcile a lost create response before retrying.
  if (!progress.app) {
    progress.app = await resolveApp({ api, progress });
    await persist();
  }
  const base = `apps/${progress.app.id}`;
  if (!progress.artifactId) {
    const artifact = z
      .object({ id, digest: z.string() })
      .parse(await api({ path: `${base}/artifacts`, body: { url: BINARY } }));
    progress.artifactId = artifact.id;
    await persist();
  }
  if (!progress.importId) {
    progress.importId = await upload({ base, file: Bun.file(path) });
    await persist();
  }
  const releases = `${base}/deployments`;
  if (!progress.deploymentId) {
    const { deployments } = z
      .object({ deployments: deployment.array() })
      .parse(await api({ path: releases }));
    const release =
      deployments[0] ??
      deployment.parse(
        await api({
          path: releases,
          body: {
            artifactId: progress.artifactId,
            initialDataFrom: progress.importId,
          },
        }),
      );
    if (release.artifactId !== progress.artifactId) {
      throw new Error('This cloud instance is running a different deployment.');
    }
    progress.deploymentId = release.id;
    await persist();
  }
  await waitForDeployment({ api, progress, releases });
  await saveConnection({
    directory,
    connection: {
      state: 'pairing',
      origin: progress.app.origin,
      setupCode: progress.setupCode,
      digest: progress.digest,
      localWorkspaceId: progress.localWorkspaceId,
    },
  });
  await rm(path, { force: true });
}
type Api = ReturnType<typeof nibrun>['api'];
async function resolveApp({ api, progress }: { api: Api; progress: Progress }) {
  const { apps } = z.object({ apps: appSchema.array() }).parse(await api({ path: 'apps' }));
  const app =
    apps.find((a) => a.name === progress.name) ??
    appSchema.parse(
      await api({
        path: 'apps',
        body: {
          name: progress.name,
          config: {
            access: { kind: 'public' },
            httpPort: 3000,
            environment: {
              CONTEXT_USE_SETUP_HASH: Bun.SHA256.hash(progress.setupCode, 'hex'),
            },
          },
        },
      }),
    );
  const hostname = app.hostnames.find((h) => h.kind === 'platform')?.hostname;
  if (!hostname || app.ownerId !== progress.ownerId || app.name !== progress.name) {
    throw new Error('Cannot verify the new cloud instance.');
  }
  return { id: app.id, origin: cloudOrigin(`https://${hostname}`) };
}
async function waitForDeployment({
  api,
  progress,
  releases,
}: {
  api: Api;
  progress: Progress;
  releases: string;
}) {
  const deadline = Date.now() + TIMEOUT;
  while (Date.now() < deadline) {
    const current = deployment.parse(await api({ path: `${releases}/${progress.deploymentId}` }));
    if (
      current.state === 'running' &&
      current.id === progress.deploymentId &&
      current.artifactId === progress.artifactId
    ) {
      return;
    }
    if (!['pending', 'starting'].includes(current.state)) {
      throw new Error(
        `Deployment ${progress.name} is ${current.state}. Check the status of your cloud instance.`,
      );
    }
    await Bun.sleep(POLL_INTERVAL);
  }
  throw new Error('Your cloud instance is still starting. Resume to check the same deployment.');
}

async function prepare({
  path,
  ownerId,
  dataDirectory,
}: {
  path: string;
  ownerId: string;
  dataDirectory: string;
}): Promise<Progress> {
  const bytes = 32;
  const setupCode = randomBytes(bytes).toString('base64url');
  const privateMode = 0o600;
  await using file = await open(path, 'w', privateMode);
  const digest = await createLocalArchive({
    path,
    dataDirectory,
    setupHash: Bun.SHA256.hash(setupCode, 'hex'),
  });
  await file.sync();
  return {
    state: 'deploying',
    name: `context-use-${crypto.randomUUID()}`,
    setupCode,
    ownerId,
    digest,
  };
}
