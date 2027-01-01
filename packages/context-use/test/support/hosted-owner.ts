import { expect } from 'bun:test';
import type { ContextUse } from '#backend/main.ts';
import { testPasskey } from './test-passkey.ts';

const OK = 200;
export const cloudUrl = new URL('https://workspace.example.org');
export function cookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
}

export async function register({
  host,
  setupCode,
  clientName,
  expected = OK,
  device = testPasskey(cloudUrl.hostname),
}: {
  host: ContextUse;
  setupCode?: string;
  clientName?: string;
  expected?: number;
  device?: ReturnType<typeof testPasskey>;
}) {
  const options = await host.app.fetch(
    new Request(new URL('/api/auth/passkey/generate-register-options', cloudUrl)),
  );
  const { challenge } = await options.json();
  const response = await host.app.fetch(
    new Request(new URL('/api/auth/passkey/verify-registration', cloudUrl), {
      method: 'POST',
      headers: {
        origin: cloudUrl.origin,
        cookie: cookies(options),
        ...(clientName ? { 'x-context-client-name': encodeURIComponent(clientName) } : {}),
        ...(setupCode ? { 'x-context-setup-code': setupCode } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        response: device.registration({ origin: cloudUrl.origin, challenge }),
        createSession: true,
      }),
    }),
  );
  expect(response.status).toBe(expected);
  return cookies(response);
}
