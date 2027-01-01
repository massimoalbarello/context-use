import { Link } from '@tanstack/react-router';
import { ArrowRight, CircleAlert, RefreshCw } from 'lucide-react';
import type { SyncProvider } from '../../queries/managed-syncs';
import { Badge } from '../ui/badge';
import { providerAuthorization } from './authorization';
import { LastSuccessfulSync } from './last-successful-sync';

export function SyncPreview({ provider }: { provider: SyncProvider }) {
  const authorization = providerAuthorization(provider);
  const paused = provider.syncs.some(
    (sync) => sync.state === 'paused' || sync.state === 'reprocess-required',
  );
  const failed = provider.syncs.some((sync) => sync.state === 'error');
  return (
    <Link
      data-slot="card"
      to="/app/syncs/$providerId"
      params={{ providerId: provider.id }}
      search={{ tab: authorization.setup ? 'authorization' : 'sync' }}
      className="flex min-w-0 flex-col gap-4 rounded-xl border p-6 transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-ring"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <RefreshCw aria-hidden="true" className="size-5 text-muted-foreground" />
          <h2 className="font-semibold text-lg">{provider.name}</h2>
        </div>
        <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
      </div>
      <p className="flex-1 text-muted-foreground text-sm">{provider.description}</p>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={authorization.guidance ? 'destructive' : 'secondary'}>
            {authorization.guidance && <CircleAlert aria-hidden="true" />}
            {authorization.label}
          </Badge>
          {paused && <Badge variant="outline">Paused</Badge>}
          {failed && !authorization.guidance && <Badge variant="outline">Sync error</Badge>}
        </div>
        {provider.account.status !== 'disconnected' && (
          <dl className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted-foreground">Last successful sync</dt>
            <dd>
              <LastSuccessfulSync syncs={provider.syncs} />
            </dd>
          </dl>
        )}
      </div>
    </Link>
  );
}
