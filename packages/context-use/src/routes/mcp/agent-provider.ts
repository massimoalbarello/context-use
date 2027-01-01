export const agentProviderHeader = 'x-context-use-agent-provider';

// This label is for History only. The authenticated owner session grants access.
export function agentProviderName(request?: Request) {
  const name = request?.headers.get(agentProviderHeader);
  if (!name || !/^[A-Za-z0-9][A-Za-z0-9 .+-]{0,47}$/.test(name)) {
    throw new Error('Invalid agent provider.');
  }
  return name;
}
