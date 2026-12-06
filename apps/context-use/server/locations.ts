import type { ContextUseOptions } from '@context-use/headless';
export const authPages = { login: '/app/login', consent: '/app/mcp/authorize' };

export const syncProviderLocation: ContextUseOptions['syncProviderLocation'] = (input) => {
  return `/app/syncs/${encodeURIComponent(input.providerId)}?tab=authorization&authorization=${input.outcome}`;
};
