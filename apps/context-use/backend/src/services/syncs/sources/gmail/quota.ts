import { setTimeout } from 'node:timers/promises';
import type { ProviderOperations, SyncContext } from '@context-use/open-sync/definition';

// https://developers.google.com/workspace/gmail/api/guides/quotas
// Leave headroom below the per-user limit of 6,000 units/minute.
export const GMAIL_QUOTA_UNITS_PER_MINUTE = 4500;
const MINUTE_MS = 60_000;
const GET_COST = new Map([
  ['/users/me/profile', 1],
  ['/users/me/labels', 1],
  ['/users/me/history', 2],
  ['/users/me/threads', 10],
]);
const THREAD_METADATA_COST = 40;
const FULL_THREAD_COST = 120;
const ATTACHMENT_COST = 20;

export interface GmailQuotaClock {
  now(): number;
  wait(input: { ms: number; signal: AbortSignal }): Promise<void>;
}
const systemClock: GmailQuotaClock = {
  now: () => performance.now(),
  wait: ({ ms, signal }) => setTimeout(ms, undefined, { signal }),
};

export function paceGmailRequests(input: {
  context: SyncContext;
  clock?: GmailQuotaClock;
}): ProviderOperations {
  const { provider, signal } = input.context;
  const clock = input.clock ?? systemClock;
  // Acquisitions and provider calls are sequential for this mailbox. Starting
  // each page empty prevents retries and restarts from granting another burst.
  let lastRequest = clock.now();
  async function charge(units: number) {
    const interval = (units * MINUTE_MS) / GMAIL_QUOTA_UNITS_PER_MINUTE;
    const remaining = Math.ceil(lastRequest + interval - clock.now());
    if (remaining > 0) {
      await clock.wait({ ms: remaining, signal });
    }
    signal.throwIfAborted();
    lastRequest = clock.now();
  }
  const download = provider.download?.bind(provider);
  return {
    ...provider,
    async get(input) {
      const cost =
        GET_COST.get(input.path) ??
        (input.query?.format === 'metadata' ? THREAD_METADATA_COST : FULL_THREAD_COST);
      await charge(cost);
      return provider.get(input);
    },
    ...(download && {
      async download(input) {
        await charge(ATTACHMENT_COST);
        return download(input);
      },
    }),
  };
}
