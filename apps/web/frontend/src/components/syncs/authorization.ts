import type { SyncProvider } from '../../queries/managed-syncs';

export function providerAuthorization(provider: SyncProvider) {
  const { oauthApp, account, apiKeySetupUrl } = provider;
  if (oauthApp && !oauthApp.configured && !oauthApp.automaticRegistration) {
    return { label: 'App setup needed', setup: true };
  }
  switch (account.status) {
    case 'disconnected':
      return { label: 'Account not connected', setup: true };
    case 'connected':
      return { label: 'Authorized' };
    case 'reauthorization-required':
      return apiKeySetupUrl
        ? { label: 'New API key needed', guidance: 'Replace your API key to restore access.' }
        : {
            label: 'Reauthorization needed',
            guidance: `Reauthorize your ${provider.name} account to restore access.`,
          };
    case 'error':
      return apiKeySetupUrl
        ? {
            label: 'Check API key',
            guidance: `We couldn't confirm access to ${provider.name}. Check your API key and its permissions.`,
          }
        : {
            label: 'Check authorization',
            guidance: `We couldn't confirm access to ${provider.name}. If your authorization expired, reauthorize your account.`,
          };
  }
}
