import { Button } from '@repo/ui/button';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ApiSyncBadges } from '../components/syncs/api-sync-badges';
import { shortcutOrigin } from '../components/syncs/assets-shortcut';
import { SyncQueryState } from '../components/syncs/query-state';
import { SyncCredential } from '../components/syncs/sync-credential';
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '../components/ui/alert-dialog';
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog';
import { applicationOrigin } from '../lib/application-origin';
import { useRevokeApiKey, useRotateApiKey } from '../lib/hooks/use-api-keys';
import { type ApiSync, apiKeysQueryOptions } from '../queries/api-keys';

export const Route = createFileRoute('/app/syncs/api/$syncId')({ component: ApiSyncRoute });

function ApiSyncRoute() {
  const { syncId } = Route.useParams();
  const query = useQuery(apiKeysQueryOptions);
  const sync = query.data?.items.find((item) => item.readableId === syncId);
  return (
    <>
      <SyncQueryState query={query} />
      {query.isSuccess && !sync && <p role="alert">This sync is not available.</p>}
      {sync && <ApiSyncDetail key={sync.readableId} sync={sync} />}
    </>
  );
}

function ApiSyncDetail({ sync }: { sync: ApiSync }) {
  return (
    <div className="grid gap-8">
      <header className="grid gap-3">
        <h1 className="font-semibold text-3xl tracking-tight [overflow-wrap:anywhere]">
          {sync.name}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <ApiSyncBadges sync={sync} />
          <span className="text-muted-foreground text-sm">
            Created{' '}
            <time dateTime={sync.createdAt}>{new Date(sync.createdAt).toLocaleString()}</time>
          </span>
        </div>
      </header>
      {sync.revokedAt ? (
        <p>
          Access was revoked on{' '}
          <time dateTime={sync.revokedAt}>{new Date(sync.revokedAt).toLocaleString()}</time>.
          Existing records and assets are still available.
        </p>
      ) : (
        <ApiSyncActions sync={sync} />
      )}
    </div>
  );
}

function ApiSyncActions({ sync }: { sync: ApiSync }) {
  const rotate = useRotateApiKey();
  const revoke = useRevokeApiKey();
  const pending = rotate.isPending || revoke.isPending;
  const shortcut = sync.syncKind === 'assets-shortcut';
  const canReplace = !shortcut || shortcutOrigin(applicationOrigin()).supported;
  return (
    <section className="grid max-w-xl gap-4">
      <h2 className="font-semibold text-xl">API key</h2>
      <p className="text-muted-foreground text-sm">
        This key can create and update records and upload assets. If you’ve lost it, replace it to
        get a new one.
      </p>
      {!canReplace && (
        <p className="text-sm">
          Open this dashboard at its HTTPS domain to replace the shortcut key.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button disabled={pending || !canReplace} variant="outline">
                {rotate.isPending ? 'Replacing…' : 'Replace API key'}
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogTitle>Replace this API key?</AlertDialogTitle>
            <AlertDialogDescription>
              The current key will stop working immediately.{' '}
              {shortcut
                ? 'Set up the shortcut again with the new setup value.'
                : 'Update every app or script using this key.'}{' '}
              The sync name and history will stay the same.
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="outline">Cancel</Button>} />
              <AlertDialogClose
                render={
                  <Button
                    onClick={() => {
                      revoke.reset();
                      rotate.mutate({ keyReadableId: sync.readableId });
                    }}
                  >
                    Replace key
                  </Button>
                }
              />
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button disabled={pending} variant="destructive">
                {revoke.isPending ? 'Revoking…' : 'Revoke access'}
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              Revoke access for {sync.name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This API key will stop working immediately. Existing records and assets will remain
              available.
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="outline">Cancel</Button>} />
              <AlertDialogClose
                render={
                  <Button
                    variant="destructive"
                    onClick={() => {
                      rotate.reset();
                      revoke.mutate({ keyReadableId: sync.readableId });
                    }}
                  >
                    Revoke API key
                  </Button>
                }
              />
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {(rotate.error || revoke.error) && (
        <p role="alert" className="text-destructive text-sm">
          {rotate.error?.message ?? revoke.error?.message}
        </p>
      )}
      {rotate.data && (
        <Dialog
          open
          disablePointerDismissal
          onOpenChange={(open) => {
            if (!open) {
              rotate.reset();
            }
          }}
        >
          <DialogContent>
            <DialogTitle className="[overflow-wrap:anywhere]">Set up {sync.name}</DialogTitle>
            <SyncCredential sync={sync} apiKey={rotate.data.apiKey} onDone={rotate.reset} />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
