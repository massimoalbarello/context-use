import { buttonVariants } from '@repo/ui/button';
import { ContextUseLogo } from '@repo/ui/context-use-logo';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { ArrowLeft, Cloud, Monitor } from 'lucide-react';
import { AuthLayout } from '../components/auth/auth-layout';
import { AgentSetup } from '../components/setup/agent-setup';
import { PairingForm } from '../components/setup/connection-form';
import { desktop } from '../lib/desktop';
import { internalAppPath } from '../lib/internal-app-path';
import { mcpClientsQueryOptions } from '../queries/mcp-clients';

export const Route = createFileRoute('/app/setup')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string; step?: 'cloud' } => ({
    redirect: internalAppPath(search.redirect),
    step: search.step === 'cloud' ? 'cloud' : undefined,
  }),
  beforeLoad: ({ context, location }) => {
    if (!context.session) {
      throw redirect({ to: '/app/login', search: { redirect: location.href } });
    }
  },
  loader: async ({ context }) => {
    if (desktop) {
      return { empty: await desktop.isEmpty() };
    }
    return context.queryClient.ensureQueryData(mcpClientsQueryOptions);
  },
  component: SetupRoute,
});

function SetupRoute() {
  const { redirect: redirectTo, step } = Route.useSearch();
  const data = Route.useLoaderData();

  if ('empty' in data) {
    if (desktop && data.empty && step === 'cloud') {
      return (
        <AuthLayout title="Sign in to Context Use">
          <div className="mt-8 grid gap-4">
            <PairingForm bridge={desktop} />
            <Link
              className={buttonVariants({ variant: 'ghost' })}
              to="/app/setup"
              search={{ redirect: redirectTo }}
            >
              <ArrowLeft aria-hidden="true" />
              Back to setup
            </Link>
          </div>
        </AuthLayout>
      );
    }
    return (
      <AuthLayout title="Get started">
        <div className="mt-8 grid gap-3">
          {data.empty && (
            <Link
              className={buttonVariants({ size: 'lg' })}
              to="/app/setup"
              search={{ step: 'cloud', redirect: redirectTo }}
            >
              <Cloud aria-hidden="true" />
              Sign in to your Context Use cloud instance
            </Link>
          )}
          <Link
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
            to="/app/entities/new"
            search={{ redirect: redirectTo }}
          >
            <Monitor aria-hidden="true" />
            Create your local Context Use instance
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <main className="mx-auto grid min-h-full w-full max-w-3xl content-start gap-10 px-5 py-12 md:px-8 md:py-16">
      <header className="mx-auto grid max-w-2xl justify-items-center gap-3 text-center">
        <ContextUseLogo className="mb-3 size-16" />
        <h1 className="font-semibold text-4xl tracking-tight">
          Set up Context Use with your agent
        </h1>
        <p className="text-lg text-muted-foreground leading-relaxed">
          Connect via MCP and let your agent start curating your context.
        </p>
      </header>

      <AgentSetup mcpServerUrl={data.serverUrl} />

      <Link
        className={buttonVariants({
          variant: 'ghost',
          className: 'justify-self-center text-muted-foreground',
        })}
        to="/app/entities/new"
        search={{ redirect: redirectTo }}
      >
        Alternatively, set it up manually
      </Link>
    </main>
  );
}
