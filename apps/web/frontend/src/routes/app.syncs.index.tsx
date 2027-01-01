import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, CircleAlert, RefreshCw } from 'lucide-react';
import { AssetsShortcut } from '../components/syncs/assets-shortcut';
import { providerAuthorization } from '../components/syncs/authorization';
import { LastSuccessfulSync } from '../components/syncs/last-successful-sync';
import { SyncQueryState } from '../components/syncs/query-state';
import { Badge } from '../components/ui/badge';
import { managedSyncsQueryOptions, type SyncProvider } from '../queries/managed-syncs';

export const Route = createFileRoute('/app/syncs/')({ component: SyncsIndex });
function SyncsIndex() {
  const query = useQuery(managedSyncsQueryOptions);
  return (
    <div className="grid gap-9">
      <header className="grid gap-2">
        <h1 className="font-semibold text-3xl tracking-tight">Syncs</h1>
        <p className="text-muted-foreground">
          Connect your accounts and devices to bring activity into Context Use.
        </p>
      </header>
      <SyncQueryState query={query} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AssetsShortcut />
        {query.data?.map((provider) => (
          <SyncPreview key={provider.id} provider={provider} />
        ))}
      </div>
    </div>
  );
}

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
        <dl className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs">
          <dt className="text-muted-foreground">Last successful sync</dt>
          <dd>
            <LastSuccessfulSync syncs={provider.syncs} />
          </dd>
        </dl>
      </div>
    </Link>
  );
}
