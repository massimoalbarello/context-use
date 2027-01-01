import { checkPairingTarget, cloudOrigin, loadConnection, saveConnection } from './connection.mjs';

export async function finishPairing({
  directory,
  origin,
  cookie,
  empty,
  request = fetch,
}: {
  directory: string;
  origin: string;
  cookie: string;
  empty: boolean;
  request?: (input: Request) => Promise<Response>;
}) {
  const state = await loadConnection(directory);
  if (!state && !empty) {
    throw new Error('Only an empty workspace can connect to an existing instance.');
  }
  checkPairingTarget({ connection: state, origin });
  const timeout = 30_000;
  const response = await request(
    new Request(`${cloudOrigin(origin)}/api/owner-registration`, {
      headers: { cookie },
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    }),
  );
  if (!response.ok) {
    throw new Error('Could not verify the cloud workspace.');
  }
  const status = await response.json();
  if (
    status?.ownerRegistered !== true ||
    (state?.state === 'pairing' && status.workspaceDigest !== state.digest)
  ) {
    throw new Error('The hosted workspace does not match this deployment.');
  }
  if (!state || state.state === 'pairing') {
    // Only the verified deployment can carry this Mac’s local workspace identity forward.
    await saveConnection({
      directory,
      connection: { origin, state: 'connected', localWorkspaceId: state?.localWorkspaceId },
    });
  }
}
