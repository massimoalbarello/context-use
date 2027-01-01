import { setTimeout as delay } from 'node:timers/promises';
import { createAuthClient } from 'better-auth/client';
import { deviceAuthorizationClient } from 'better-auth/client/plugins';

export const NIBRUN = 'https://app.nibrun.com';

export async function signInToNibrun(approve) {
  const client = createAuthClient({ baseURL: NIBRUN, plugins: [deviceAuthorizationClient()] });
  const clientId = 'context-use-desktop';
  const { data } = await client.device.code({ client_id: clientId });
  if (!data || new URL(data.verification_uri_complete).origin !== NIBRUN) {
    throw new Error('Could not start sign-in. Try again.');
  }
  const second = 1000;
  const backoffSeconds = 5;
  const slowDown = backoffSeconds * second;
  const deadline = Date.now() + data.expires_in * second;
  let interval = data.interval * second;
  await approve({ code: data.user_code, url: data.verification_uri_complete });
  while (Date.now() < deadline) {
    await delay(interval);
    const result = await client.device.token({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: data.device_code,
      client_id: clientId,
    });
    if (result.data) {
      return result.data.access_token;
    }
    if (result.error.error === 'slow_down') {
      interval += slowDown;
    } else if (result.error.error !== 'authorization_pending') {
      break;
    }
  }
  throw new Error('Sign-in was declined or expired. Try again.');
}
