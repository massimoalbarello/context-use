import { Button, buttonVariants } from '@repo/ui/button';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { ArrowUpRight } from 'lucide-react';
import { hasDesktopAgent } from '../lib/desktop';
import { useAgent, useAgentCommand } from '../queries/agent';

export const Route = createFileRoute('/app/settings/agent')({
  beforeLoad: () => {
    if (!hasDesktopAgent()) {
      throw redirect({ to: '/app/settings', replace: true });
    }
  },
  component: AgentSettings,
});

function AgentSettings() {
  const query = useAgent();
  const action = useAgentCommand();
  const state = query.data;
  const error = action.error?.message ?? query.error?.message ?? action.data?.error;
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-10 px-5 py-10 md:px-10 md:py-12">
      <header>
        <h1 className="font-semibold text-3xl tracking-tight">Agent</h1>
      </header>
      <section className="grid gap-4" aria-labelledby="subscription-heading">
        <h2 id="subscription-heading" className="font-semibold text-xl">
          ChatGPT subscription
        </h2>
        {state?.account ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid min-w-0 gap-1">
              <p className="break-all text-sm">{state.account}</p>
              <a
                className="inline-flex w-fit items-center gap-1 text-muted-foreground text-sm underline underline-offset-4 hover:text-foreground"
                target="_blank"
                rel="noreferrer"
                href="https://chatgpt.com/settings/usage"
              >
                Manage usage
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </a>
            </div>
            <Button
              variant="outline"
              disabled={action.isPending || Boolean(state.status)}
              onClick={() =>
                action.mutate({
                  command: { action: 'disconnect', connectionId: state.connectionId },
                })
              }
            >
              {action.isPending ? 'Disconnecting…' : 'Disconnect ChatGPT'}
            </Button>
          </div>
        ) : state ? (
          <Link className={buttonVariants({ className: 'w-fit' })} to="/app/agent">
            Connect ChatGPT
          </Link>
        ) : query.isError ? (
          <Button className="w-fit" variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        ) : (
          <p role="status">Loading subscription…</p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
