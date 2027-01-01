import { Button } from '@repo/ui/button';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Monitor } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ClientNameForm } from '../components/client-name-form';
import { CopyableValue } from '../components/copyable-value';
import { ResourceDetailActions } from '../components/knowledge/resource-detail-actions';
import { ConnectionForm } from '../components/setup/connection-form';
import { FieldError } from '../components/ui/field';
import { defaultClientName } from '../lib/client-name';
import { desktop } from '../lib/desktop';
import {
  authorizeClient,
  type ConnectedClient,
  clientsQuery,
  disconnect,
  renameClient,
} from '../queries/connected-clients';

export const Route = createFileRoute('/app/settings/clients')({
  validateSearch: (search: Record<string, unknown>) => {
    const { challenge, state, requestedAt } = search;
    if (
      typeof challenge === 'string' &&
      /^[\w-]{43}$/.test(challenge) &&
      typeof state === 'string' &&
      /^[\w-]{43}$/.test(state) &&
      typeof requestedAt === 'number' &&
      Number.isSafeInteger(requestedAt)
    ) {
      return { challenge, state, requestedAt };
    }
    return {};
  },
  component: CloudSettings,
});

function CloudSettings() {
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-10 px-5 py-10 md:px-10 md:py-12">
      <h1 className="font-semibold text-3xl tracking-tight">Cloud</h1>
      {desktop ? (
        <ConnectionForm bridge={desktop} />
      ) : (
        <>
          <ClientPairing />
          <CopyableValue label="Instance URL" value={window.location.origin} />
          <ConnectedClients />
        </>
      )}
    </div>
  );
}

type PairingRequest = Parameters<typeof authorizeClient>[0] & { requestedAt: number };
const PAIRING_TIMEOUT_MS = 300_000;

function ClientPairing() {
  const { challenge, state, requestedAt } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [request, setRequest] = useState<PairingRequest | null>(null);

  const dismiss = useCallback(() => setRequest(null), []);

  // Consume the browser handoff only after sign-in. Reloading Cloud must not replay it.
  useEffect(() => {
    if (challenge && state && requestedAt !== undefined) {
      const age = Date.now() - requestedAt;
      setRequest(age >= 0 && age < PAIRING_TIMEOUT_MS ? { challenge, state, requestedAt } : null);
      void navigate({ search: {}, replace: true });
    }
  }, [challenge, state, requestedAt, navigate]);

  return request && <Approval key={request.state} request={request} dismiss={dismiss} />;
}

function Approval({ request, dismiss }: { request: PairingRequest; dismiss: () => void }) {
  const matchLength = 8;
  const { challenge, state, requestedAt } = request;
  const approval = useMutation({
    mutationFn: () => authorizeClient({ challenge, state }),
    gcTime: 0,
  });
  const cache = useQueryClient();

  useEffect(() => {
    if (approval.isPending) {
      return;
    }
    const start = approval.data ? approval.submittedAt : requestedAt;
    const timer = setTimeout(dismiss, start + PAIRING_TIMEOUT_MS - Date.now());
    return () => clearTimeout(timer);
  }, [dismiss, approval.isPending, approval.data, approval.submittedAt, requestedAt]);

  if (approval.data) {
    return (
      <section className="grid gap-4 rounded-xl border p-5">
        <CopyableValue label="One-time code" value={approval.data} />
        <p>
          Paste this code in the client within five minutes. Never share it with another person.
        </p>
        <Button
          className="justify-self-start"
          onClick={() => {
            dismiss();
            void cache.invalidateQueries({ queryKey: clientsQuery.queryKey });
          }}
        >
          Done
        </Button>
      </section>
    );
  }
  return (
    <section className="grid gap-4 rounded-xl border p-5">
      <h2 className="font-semibold text-xl">Connect a client</h2>
      <p>
        Only approve if you started this connection. Check that the client shows{' '}
        <strong className="font-mono">{state.slice(0, matchLength)}</strong>. This gives the client
        full access to your workspace.
      </p>
      <div className="flex gap-2">
        <Button disabled={approval.isPending} onClick={() => approval.mutate()}>
          Approve client
        </Button>
        <Button variant="ghost" disabled={approval.isPending} onClick={dismiss}>
          Cancel
        </Button>
      </div>
      {approval.error && <FieldError>{approval.error.message}</FieldError>}
    </section>
  );
}

function ConnectedClients() {
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold text-xl">Connected clients</h2>
      <p className="text-muted-foreground text-sm">
        To connect a client, open Settings → Cloud in an empty workspace and enter the instance URL
        above. Verifying your passkey lets you connect, rename, or disconnect clients for two
        minutes in this browser.
      </p>
      <ClientList />
    </section>
  );
}

function ClientList() {
  const cache = useQueryClient();
  const clients = useQuery(clientsQuery);
  const revoke = useMutation({
    mutationFn: disconnect,
    onSuccess: () => cache.invalidateQueries({ queryKey: clientsQuery.queryKey }),
  });

  if (clients.isPending) {
    return <p role="status">Loading connected clients…</p>;
  }
  if (clients.isError) {
    return (
      <>
        <FieldError>Unable to load connected clients.</FieldError>
        <Button
          className="justify-self-start"
          variant="outline"
          disabled={clients.isFetching}
          onClick={() => void clients.refetch()}
        >
          Try again
        </Button>
      </>
    );
  }
  return (
    <>
      <div className="divide-y">
        {clients.data.map((client) => (
          <ClientRow
            key={client.id}
            client={client}
            disconnecting={revoke.isPending}
            onDisconnect={() => revoke.mutate(client.id)}
          />
        ))}
      </div>
      {revoke.error && <FieldError>{revoke.error.message}</FieldError>}
    </>
  );
}

function ClientRow({
  client,
  disconnecting,
  onDisconnect,
}: {
  client: ConnectedClient;
  disconnecting: boolean;
  onDisconnect: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const cache = useQueryClient();
  const rename = useMutation({
    mutationFn: renameClient,
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: clientsQuery.queryKey });
      setEditing(false);
    },
  });
  const name = client.name ?? defaultClientName(client.userAgent);
  return (
    <div className="flex items-start gap-4 py-4 sm:items-center">
      <Monitor className="size-5 shrink-0" aria-hidden="true" />
      {editing ? (
        <ClientNameForm
          className="min-w-0 flex-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
          initialName={name}
          pending={rename.isPending}
          error={rename.error}
          onSubmit={(name) => rename.mutate({ id: client.id, name })}
        >
          <ResourceDetailActions
            mode="edit"
            resource="client"
            pending={rename.isPending}
            onCancel={() => setEditing(false)}
          />
        </ClientNameForm>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="grid min-w-0 flex-1 gap-1">
            <strong className="truncate font-medium text-sm" title={name}>
              {name}
            </strong>
            <span className="text-muted-foreground text-xs">
              {client.current && (
                <>
                  <span>This client</span> ·{' '}
                </>
              )}
              Connected {new Date(client.createdAt).toLocaleString()}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <ResourceDetailActions
              mode="view"
              resource="client"
              onEdit={() => {
                rename.reset();
                setEditing(true);
              }}
            >
              {!client.current && (
                <Button variant="outline" size="lg" disabled={disconnecting} onClick={onDisconnect}>
                  Disconnect
                </Button>
              )}
            </ResourceDetailActions>
          </div>
        </div>
      )}
    </div>
  );
}
