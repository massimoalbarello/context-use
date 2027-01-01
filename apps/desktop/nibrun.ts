import { z } from 'zod';
import { NIBRUN } from './login.mjs';

export const TIMEOUT = 300_000;
const NO_CONTENT = 204;
export const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
type Transport = (input: Request) => Promise<Response>;

export function nibrun({
  token,
  signal,
  request = fetch,
}: {
  token: string;
  signal: AbortSignal;
  request?: Transport;
}) {
  const send = (input: Request): Promise<Response> =>
    request(
      new Request(input, {
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
      }),
    );
  const api = async ({
    path,
    body,
    method = body ? 'POST' : 'GET',
  }: {
    path: string;
    body?: object;
    method?: 'PATCH' | 'POST' | 'GET';
  }) => {
    const response = await send(
      new Request(`${NIBRUN}/api/${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
    if (!response.ok) {
      throw new Error(`The cloud service rejected ${method} ${path} (${response.status}).`);
    }
    return response.status === NO_CONTENT ? null : response.json();
  };
  async function upload({ base, file }: { base: string; file: Blob }) {
    const { url, importId } = z.object({ importId: id, url: z.url({ protocol: /^https$/ }) }).parse(
      await api({
        path: `${base}/imports`,
        body: { filename: 'initial.zip', sizeBytes: file.size },
      }),
    );
    const path = `${base}/imports/${importId}`;
    try {
      const response = await send(
        new Request(url, {
          method: 'PUT',
          body: file.stream(),
          headers: { 'content-length': String(file.size) },
        }),
      );
      if (!response.ok) {
        throw new Error('Upload to the cloud failed.');
      }
    } catch (error) {
      await api({ path, body: { upload: 'failed' }, method: 'PATCH' }).catch(() => undefined);
      throw error;
    }
    await api({ path, body: { upload: 'complete' }, method: 'PATCH' });
    return importId;
  }
  return { api, upload };
}
