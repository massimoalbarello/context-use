import type { ApiKeyAuthenticationContract } from '#backend/services/api-keys/service.ts';

export function authenticateApiKey({
  request,
  apiKeysService,
}: {
  request: Request;
  apiKeysService: ApiKeyAuthenticationContract;
}) {
  const header = request.headers.get('authorization');
  return header?.startsWith('Bearer ')
    ? apiKeysService.authenticate({ apiKey: header.slice('Bearer '.length) })
    : null;
}
