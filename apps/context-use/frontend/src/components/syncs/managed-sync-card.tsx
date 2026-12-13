import { Button, buttonVariants } from '@repo/ui/button';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, CircleAlert, History, Pause, Play, RefreshCw } from 'lucide-react';
import type { ManagedSync, ManagedSyncAction } from '../../queries/managed-syncs';
import { Badge } from '../ui/badge';
import { LastSuccessfulSync } from './last-successful-sync';

const stateLabels = {
  'setup-required': 'Waiting for app setup',
  disconnected: 'Waiting for account',
  ready: 'Up to date',
  syncing: 'Syncing',
  paused: 'Paused',
  'reprocess-required': 'Paused',
  error: 'Needs attention',
} as const;
type Recovery = { label: string; guidance: string; action: string; onClick: () => void };
export function ManagedSyncCard(input: {
  sync: ManagedSync;
  pending: boolean;
  onAction: (action: ManagedSyncAction) => void;
  recovery?: Recovery;
}) {
  const { sync, recovery } = input;
  const connected = sync.state !== 'setup-required' && sync.state !== 'disconnected';
  const needsReprocessing = sync.state === 'reprocess-required';
  const paused = sync.state === 'paused' || needsReprocessing;
  const busy = input.pending || sync.state === 'syncing';
  const canRun = !paused && !recovery;
  return (
    <section aria-label={sync.name} className="grid gap-6 py-2">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="font-semibold text-lg">{sync.name}</h2>
          <p className="text-muted-foreground text-sm">{sync.description}</p>
        </div>
        <Badge variant={sync.state === 'error' ? 'destructive' : 'secondary'}>
          {stateLabels[sync.state]}
        </Badge>
      </div>
      <SyncNotice sync={sync} pending={input.pending} recovery={recovery} />
      {connected && (
        <>
          <dl className="grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground text-xs">Last successful sync</dt>
              <dd className="mt-1 text-sm">
                <LastSuccessfulSync syncs={[sync]} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Schedule</dt>
              <dd className="mt-1 text-sm">{paused ? 'Paused' : 'Every 30 minutes'}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/app/records"
              search={{
                provider: sync.provider,
                kind: sync.kinds.length === 1 ? sync.kinds[0] : undefined,
              }}
              className={buttonVariants({ variant: 'outline' })}
            >
              View records
              <ArrowUpRight aria-hidden="true" />
            </Link>
            {canRun && (
              <Button variant="outline" disabled={busy} onClick={() => input.onAction('run')}>
                <RefreshCw aria-hidden="true" />
                Sync now
              </Button>
            )}
            {(canRun || needsReprocessing) && (
              <Button variant="outline" disabled={busy} onClick={() => input.onAction('resync')}>
                <History aria-hidden="true" />
                Reprocess history
              </Button>
            )}
            {!needsReprocessing && (
              <Button
                variant="ghost"
                disabled={input.pending}
                onClick={() => input.onAction(sync.state === 'paused' ? 'resume' : 'pause')}
              >
                {sync.state === 'paused' ? (
                  <Play aria-hidden="true" />
                ) : (
                  <Pause aria-hidden="true" />
                )}
                {sync.state === 'paused' ? 'Resume' : 'Pause'}
              </Button>
            )}
          </div>
          {canRun && (
            <p className="text-muted-foreground text-sm">
              Reprocess history fetches available source history again and updates saved records.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function SyncNotice({
  sync,
  pending,
  recovery,
}: {
  sync: ManagedSync;
  pending: boolean;
  recovery?: Recovery;
}) {
  return (
    <>
      {recovery && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border p-4">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="grid justify-items-start gap-3">
            <div className="grid gap-1 text-sm">
              <h3 className="font-medium">{recovery.label}</h3>
              <p className="text-muted-foreground">
                {recovery.guidance}
                {sync.state === 'paused' && ' Then select Resume to continue syncing.'}
              </p>
            </div>
            <Button disabled={pending} onClick={recovery.onClick}>
              {recovery.action}
            </Button>
          </div>
        </div>
      )}
      {sync.state !== 'ready' && (!recovery || sync.state === 'reprocess-required') && (
        <p role="status" className="text-muted-foreground text-sm">
          {sync.message}
        </p>
      )}
    </>
  );
}
