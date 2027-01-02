import { buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { ContextUseBrand } from '@repo/ui/context-use-brand';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { KnowledgeWorkspaceProvider } from '../components/knowledge/knowledge-workspace';
import { WorkspaceHistory } from '../components/knowledge/workspace-history';
import { Eyebrow } from '../components/layout/eyebrow';
import { availableInWorkspace, desktop } from '../lib/desktop';
import { MAIN_KNOWLEDGE_PATH } from '../lib/knowledge-navigation';
import { profileQueryOptions } from '../queries/profile';
import { sessionQueryOptions } from '../queries/session';

export const Route = createFileRoute('/app')({
  beforeLoad: async ({ context, location }) => {
    const clients = location.pathname === '/app/settings/clients';
    if (desktop?.pending) {
      if (!clients) {
        throw redirect({ to: '/app/settings/clients' });
      }
      return { session: null, profile: null };
    }
    if (!availableInWorkspace(location.pathname)) {
      throw redirect({ to: MAIN_KNOWLEDGE_PATH });
    }
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
    const profile = session ? await context.queryClient.ensureQueryData(profileQueryOptions) : null;
    const setupPath = location.pathname === '/app/setup';
    const mcpAuthorizationPath = location.pathname === '/app/mcp/authorize';
    const firstEntityPath = location.pathname === '/app/entities/new';
    if (
      session &&
      !profile &&
      !clients &&
      !setupPath &&
      !mcpAuthorizationPath &&
      !firstEntityPath
    ) {
      throw redirect({ to: '/app/setup', search: { redirect: location.href } });
    }
    if (session && profile && setupPath) {
      throw redirect({ to: MAIN_KNOWLEDGE_PATH });
    }
    return { session, profile };
  },
  notFoundComponent: NotFoundRoute,
  component: RouteComponent,
});

function RouteComponent() {
  const { profile, session } = Route.useRouteContext();
  const loginPage = useRouterState({ select: (state) => state.location.pathname === '/app/login' });
  const showPublicHeader = !desktop && !session && !loginPage;

  return (
    <div
      className={cn(
        'grid h-dvh min-h-0 overflow-clip overscroll-none',
        showPublicHeader ? 'grid-rows-[auto_minmax(0,1fr)]' : 'grid-rows-[minmax(0,1fr)]',
      )}
    >
      {showPublicHeader && (
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-2 bg-sidebar/95 px-4 py-2 backdrop-blur md:min-h-16 md:flex-nowrap md:gap-5 md:px-8 md:py-0">
          <ContextUseBrand className="text-lg" />
          <div className="ml-auto flex shrink-0 items-center gap-3 whitespace-nowrap text-muted-foreground text-sm">
            <Link to="/app/login" className={buttonVariants({ variant: 'ghost' })}>
              Login
            </Link>
          </div>
        </header>
      )}
      <div className={cn('min-h-0', profile ? 'overflow-clip' : 'overflow-y-auto')}>
        <KnowledgeWorkspaceProvider>
          {profile ? (
            <WorkspaceHistory key={session?.user.id}>
              <Outlet />
            </WorkspaceHistory>
          ) : (
            <Outlet />
          )}
        </KnowledgeWorkspaceProvider>
      </div>
    </div>
  );
}

function NotFoundRoute() {
  const { profile } = Route.useRouteContext();
  return (
    <main
      className={cn(
        'grid min-h-full place-items-center px-5 py-12 md:px-8',
        profile && 'h-full bg-sidebar p-2 md:p-3',
      )}
    >
      <section
        className={cn(
          'w-full max-w-xl',
          profile &&
            'flex size-full max-w-none items-center overflow-y-auto rounded-2xl bg-card px-6 py-16',
        )}
      >
        <div className="mx-auto w-full max-w-xl">
          <Eyebrow>404</Eyebrow>
          <h1 className="mt-2 font-semibold text-4xl tracking-tight">Page not found</h1>
          <p className="mt-3 text-lg text-muted-foreground leading-relaxed">
            This address may be outdated or mistyped.
          </p>
          {profile ? (
            <Link
              className={buttonVariants({ size: 'lg', className: 'mt-7' })}
              to={MAIN_KNOWLEDGE_PATH}
              replace
            >
              Open workspace
            </Link>
          ) : (
            <Link className={buttonVariants({ size: 'lg', className: 'mt-7' })} to="/app/login">
              Go to sign in
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
