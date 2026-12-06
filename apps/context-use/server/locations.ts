import type { ContextUseOptions } from '@context-use/context-use';
export const authPages = { login: '/app/login', consent: '/app/mcp/authorize' };

export const syncProviderLocation: ContextUseOptions['syncProviderLocation'] = (input) => {
  return `/app/syncs/${encodeURIComponent(input.providerId)}?tab=authorization&authorization=${input.outcome}`;
};
