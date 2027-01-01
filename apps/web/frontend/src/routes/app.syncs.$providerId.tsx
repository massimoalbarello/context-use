import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { ProviderDetail, type SyncProviderTab } from '../components/syncs/provider-detail';
import { SyncQueryState } from '../components/syncs/query-state';
import {
  useConfigureOAuthApp,
  useConfigureSyncApiKey,
  useConnectSyncProvider,
  useReauthorizeSyncProvider,
  useUpdateManagedSync,
} from '../lib/hooks/use-managed-syncs';
import { managedSyncsQueryOptions } from '../queries/managed-syncs';

export function syncProviderSearch(search: Record<string, unknown>): {
  tab: SyncProviderTab;
  authorization?: 'failed' | 'connected';
} {
  return {
    tab: search.tab === 'authorization' ? 'authorization' : 'sync',
    authorization:
      search.authorization === 'failed' || search.authorization === 'connected'
        ? search.authorization
        : undefined,
  };
}
export const Route = createFileRoute('/app/syncs/$providerId')({
  validateSearch: syncProviderSearch,
  component: SyncProviderRoute,
});
function SyncProviderRoute() {
  const { providerId } = Route.useParams();
  const { tab, authorization } = Route.useSearch();
  const navigate = Route.useNavigate();
  const query = useQuery({
    ...managedSyncsQueryOptions,
    refetchInterval:
      tab === 'sync' || authorization === 'connected'
        ? managedSyncsQueryOptions.refetchInterval
        : false,
  });
  const connect = useConnectSyncProvider();
  const reauthorize = useReauthorizeSyncProvider();
  const configure = useConfigureOAuthApp();
  const apiKey = useConfigureSyncApiKey();
  const update = useUpdateManagedSync();
  const provider = query.data?.find((item) => item.id === providerId);
  return (
    <div className="grid gap-7">
      <Link
        to="/app/syncs"
        className="flex w-fit items-center gap-2 text-muted-foreground text-sm hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All syncs
      </Link>
      <SyncQueryState query={query} />
      {query.isSuccess && !provider && <p role="alert">This sync provider is not available.</p>}
      {provider && (
        <ProviderDetail
          key={provider.id}
          provider={provider}
          tab={tab}
          authorization={authorization}
          pending={
            connect.isPending ||
            reauthorize.isPending ||
            configure.isPending ||
            apiKey.isPending ||
            update.isPending
          }
          error={connect.error ?? reauthorize.error ?? update.error}
          appError={configure.error ?? apiKey.error}
          onSaveApiKey={async (value) => {
            await apiKey.mutateAsync({ providerId: provider.id, apiKey: value });
            apiKey.reset();
            if (provider.syncs.some((sync) => sync.state === 'paused')) {
              void navigate({ search: { tab: 'sync' } });
            }
          }}
          onTabChange={(value) => {
            void navigate({ search: { tab: value } });
          }}
          onConnect={() => {
            connect.reset();
            reauthorize.reset();
            connect.mutate(provider.id);
          }}
          onReauthorize={() => {
            connect.reset();
            reauthorize.reset();
            reauthorize.mutate(provider.id);
          }}
          onSaveApp={async (credentials) => {
            await configure.mutateAsync({ providerId: provider.id, credentials });
            configure.reset();
          }}
          onAction={(action) =>
            update.mutate(action, {
              onSuccess: () => {
                if (authorization && action.action === 'resume') {
                  void navigate({ search: { tab: 'sync' }, replace: true });
                }
              },
            })
          }
        />
      )}
    </div>
  );
}
