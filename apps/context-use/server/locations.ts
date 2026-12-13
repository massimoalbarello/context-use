import type { openSync } from '@context-use/context-use/open-sync';
export const authPages = { login: '/app/login', consent: '/app/mcp/authorize' };

export const syncProviderLocation: Parameters<typeof openSync>[0]['providerLocation'] = (input) => {
  return `/app/syncs/${encodeURIComponent(input.providerId)}?tab=authorization&authorization=${input.outcome}`;
};
