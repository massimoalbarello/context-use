import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { AddApiSync } from '../components/syncs/add-api-sync';
import { SyncQueryState } from '../components/syncs/query-state';
import { SyncPreview } from '../components/syncs/sync-preview';
import { managedSyncsQueryOptions } from '../queries/managed-syncs';

export const Route = createFileRoute('/app/syncs/new')({ component: AddSync });

function AddSync() {
  const query = useQuery(managedSyncsQueryOptions);
  const navigate = Route.useNavigate();
  function done() {
    void navigate({ to: '/app/syncs', replace: true });
  }
  return (
    <div className="grid gap-8">
      <header className="grid gap-2">
        <h1 className="font-semibold text-3xl tracking-tight">Add a sync</h1>
        <p className="text-muted-foreground">
          Connect your accounts and devices to bring activity into Context Use.
        </p>
      </header>
      <SyncQueryState query={query} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AddApiSync syncKind="assets-shortcut" onDone={done} />
        <AddApiSync syncKind="api" onDone={done} />
        {query.data
          ?.filter((provider) => provider.account.status === 'disconnected')
          .map((provider) => (
            <SyncPreview key={provider.id} provider={provider} />
          ))}
      </div>
    </div>
  );
}
