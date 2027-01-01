import { ContextUseLogo } from '@repo/ui/context-use-logo';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, CodeXml } from 'lucide-react';
import { ApiSyncBadges } from '../components/syncs/api-sync-badges';
import { SyncQueryState } from '../components/syncs/query-state';
import { SyncPreview } from '../components/syncs/sync-preview';
import { type ApiSync, apiKeysQueryOptions } from '../queries/api-keys';
import { managedSyncsQueryOptions } from '../queries/managed-syncs';

export const Route = createFileRoute('/app/syncs/')({ component: SyncsIndex });

function SyncsIndex() {
  const managed = useQuery(managedSyncsQueryOptions);
  const keys = useQuery(apiKeysQueryOptions);
  const providers =
    managed.data?.filter((provider) => provider.account.status !== 'disconnected') ?? [];
  const authorized = keys.data?.items.filter((sync) => !sync.revokedAt) ?? [];
  const revoked = keys.data?.items.filter((sync) => sync.revokedAt) ?? [];
  return (
    <div className="grid gap-8">
      <SyncQueryState query={managed} label="account syncs" />
      <SyncQueryState query={keys} label="API syncs" />
      {managed.isSuccess && keys.isSuccess && !providers.length && !authorized.length && (
        <div className="grid gap-2 py-12 text-center">
          <h2 className="font-semibold text-lg">
            {revoked.length ? 'No authorized syncs' : 'No syncs yet'}
          </h2>
          <p className="text-muted-foreground">
            Add a sync to bring activity from your accounts, devices or scripts into Context Use.
          </p>
        </div>
      )}
      <div className="grid gap-4 empty:hidden sm:grid-cols-2">
        {providers.map((provider) => (
          <SyncPreview key={provider.id} provider={provider} />
        ))}
        {authorized.map((sync) => (
          <ApiSyncPreview key={sync.readableId} sync={sync} />
        ))}
      </div>
      {revoked.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-muted-foreground text-sm">
            Revoked syncs ({revoked.length})
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {revoked.map((sync) => (
              <ApiSyncPreview key={sync.readableId} sync={sync} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function ApiSyncPreview({ sync }: { sync: ApiSync }) {
  const shortcut = sync.syncKind === 'assets-shortcut';
  const Icon = shortcut ? ContextUseLogo : CodeXml;
  const date = sync.revokedAt ?? sync.createdAt;
  return (
    <Link
      data-slot="card"
      to="/app/syncs/api/$syncId"
      params={{ syncId: sync.readableId }}
      className="flex min-w-0 flex-col gap-4 rounded-xl border p-6 transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-ring"
    >
      <div className="flex items-center gap-3">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        <h2 className="flex-1 font-semibold text-lg [overflow-wrap:anywhere]">{sync.name}</h2>
        <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
        <ApiSyncBadges sync={sync} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-muted-foreground text-xs">
        <span>{sync.revokedAt ? 'Access revoked' : 'Created'}</span>
        <time dateTime={date}>
          {new Date(date).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </time>
      </div>
    </Link>
  );
}
