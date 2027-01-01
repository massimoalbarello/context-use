import type { ManagedSync } from '../../queries/managed-syncs';

export function LastSuccessfulSync({ syncs }: { syncs: ManagedSync[] }) {
  let latest: Date | undefined;
  for (const { lastSyncedAt } of syncs) {
    if (!lastSyncedAt) {
      continue;
    }
    const completed = new Date(lastSyncedAt);
    if (!latest || completed > latest) {
      latest = completed;
    }
  }
  if (!latest) {
    return <>Not yet</>;
  }
  return (
    <time dateTime={latest.toISOString()} title={latest.toLocaleString()}>
      {latest.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>
  );
}
