import { Button } from '@repo/ui/button';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Monitor } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CopyableValue } from '../components/copyable-value';
import { ConnectionForm } from '../components/setup/connection-form';
import { FieldError } from '../components/ui/field';
import { desktop } from '../lib/desktop';
import { authorizeDesktop, clientsQuery, disconnect } from '../queries/connected-clients';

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
          <DesktopPairing />
          <CopyableValue label="Instance URL" value={window.location.origin} />
          <ConnectedClients />
        </>
      )}
    </div>
  );
}

type PairingRequest = Parameters<typeof authorizeDesktop>[0] & { requestedAt: number };
const PAIRING_TIMEOUT_MS = 300_000;

function DesktopPairing() {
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
    mutationFn: () => authorizeDesktop({ challenge, state }),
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
          Paste this code in Context Use Desktop within five minutes. Never share it with another
          person.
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
      <h2 className="font-semibold text-xl">Connect Context Use Desktop</h2>
      <p>
        Only approve if you started this connection on your computer. Check that the desktop app
        shows <strong className="font-mono">{state.slice(0, matchLength)}</strong>. This gives the
        app full access to your workspace.
      </p>
      <div className="flex gap-2">
        <Button disabled={approval.isPending} onClick={() => approval.mutate()}>
          Approve desktop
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
  const { session } = Route.useRouteContext();
  const cache = useQueryClient();
  const { data } = useSuspenseQuery(clientsQuery);
  const revoke = useMutation({
    mutationFn: disconnect,
    onSuccess: () => cache.invalidateQueries({ queryKey: clientsQuery.queryKey }),
  });
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold text-xl">Connected clients</h2>
      <p className="text-muted-foreground text-sm">
        To connect another computer, open Settings → Cloud in an empty Context Use Desktop workspace
        and enter the instance URL above.
      </p>
      <div className="divide-y">
        {data.map((client) => (
          <div key={client.id} className="flex items-center gap-4 py-4">
            <Monitor className="size-5 shrink-0" aria-hidden="true" />
            <div className="grid min-w-0 flex-1 gap-1">
              <strong
                className="truncate font-medium text-sm"
                title={client.userAgent ?? undefined}
              >
                {client.userAgent?.includes('Electron/')
                  ? 'Context Use Desktop'
                  : client.userAgent || 'Browser'}
              </strong>
              <span className="text-muted-foreground text-xs">
                Connected {new Date(client.createdAt).toLocaleString()}
              </span>
            </div>
            {client.id === session?.session.id ? (
              <span className="text-muted-foreground text-sm">This device</span>
            ) : (
              <Button
                variant="outline"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(client.token)}
              >
                Disconnect
              </Button>
            )}
          </div>
        ))}
      </div>
      {revoke.error && <FieldError>{revoke.error.message}</FieldError>}
    </section>
  );
}
