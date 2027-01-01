import { MAX_CLIENT_NAME_LENGTH } from '@context-use/context-use/client';
import Bowser from 'bowser';

export const desktopClientName = 'Context Use Desktop';

export function defaultClientName(agent?: string | null) {
  if (!agent) {
    return 'Browser';
  }
  if (agent.includes('Electron/') || agent === 'Context Use client') {
    return desktopClientName;
  }
  const { browser, os, platform } = Bowser.parse(agent);
  const device = platform.model || os.name;
  const name = browser.name || 'Browser';
  return (device ? `${name} on ${device}` : name).slice(0, MAX_CLIENT_NAME_LENGTH);
}

export function clientNameHeaders(name: string) {
  return { 'x-context-client-name': encodeURIComponent(name) };
}
