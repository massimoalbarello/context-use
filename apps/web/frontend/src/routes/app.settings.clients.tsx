import { Button } from '@repo/ui/button';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Monitor } from 'lucide-react';
import { CopyableValue } from '../components/copyable-value';
import { FieldError } from '../components/ui/field';
import { authorizeDesktop, clientsQuery, disconnect } from '../queries/connected-clients';

export const Route = createFileRoute('/app/settings/clients')({
  validateSearch: (search: Record<string, unknown>) => {
    const { challenge, state } = search;
    if (
      typeof challenge === 'string' &&
      /^[\w-]{43}$/.test(challenge) &&
      typeof state === 'string' &&
      /^[\w-]{43}$/.test(state)
    ) {
      return { challenge, state };
    }
    return {};
  },
  component: ConnectedClients,
});

function ConnectedClients() {
  const { challenge, state } = Route.useSearch();
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-10 px-5 py-10 md:px-10 md:py-12">
      <h1 className="font-semibold text-3xl tracking-tight">Connected clients</h1>
      {challenge && state && <Approval key={state} challenge={challenge} state={state} />}
      <CloudClients />
    </div>
  );
}

function Approval({ challenge, state }: { challenge: string; state: string }) {
  const matchLength = 8;
  const approval = useMutation({ mutationFn: () => authorizeDesktop({ challenge, state }) });
  return (
    <section className="grid gap-4 rounded-xl border p-5">
      <h2 className="font-semibold text-xl">Connect Context Use Desktop</h2>
      <p>
        Only approve if you started this connection on your computer. Check that the desktop app
        shows <strong className="font-mono">{state.slice(0, matchLength)}</strong>. This gives the
        app full access to your workspace.
      </p>
      {approval.data ? (
        <>
          <CopyableValue label="One-time code" value={approval.data} />
          <p>
            Paste this code in Context Use Desktop within five minutes. Never share it with another
            person.
          </p>
        </>
      ) : (
        <Button
          className="justify-self-start"
          disabled={approval.isPending}
          onClick={() => approval.mutate()}
        >
          Approve desktop
        </Button>
      )}
      {approval.error && <FieldError>{approval.error.message}</FieldError>}
    </section>
  );
}

function CloudClients() {
  const { session } = Route.useRouteContext();
  const cache = useQueryClient();
  const { data } = useSuspenseQuery(clientsQuery);
  const revoke = useMutation({
    mutationFn: disconnect,
    onSuccess: () => cache.invalidateQueries({ queryKey: clientsQuery.queryKey }),
  });
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold text-xl">{window.location.host}</h2>
      <p className="text-muted-foreground text-sm">
        To connect a computer, open Connected clients in Context Use Desktop and enter this
        instance’s address.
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
