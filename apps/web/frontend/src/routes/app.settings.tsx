import { Button, buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import {
  createFileRoute,
  Link,
  Navigate,
  Outlet,
  redirect,
  useChildMatches,
  useRouterState,
} from '@tanstack/react-router';
import {
  ArrowLeft,
  Bot,
  BotMessageSquare,
  Cloud,
  Globe,
  KeyRound,
  Paintbrush,
  Plug,
  ScanFace,
} from 'lucide-react';
import { WorkspaceBack } from '../components/knowledge/workspace-history';
import { WorkspaceSplitLayout } from '../components/layout/workspace-split-layout';
import { desktop, hasDesktopAgent } from '../lib/desktop';
import { useNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { MAIN_KNOWLEDGE_PATH } from '../lib/knowledge-navigation';

const cloudPath = '/app/settings/clients';
const settings = [
  { to: '/app/settings/appearance', label: 'Appearance', icon: Paintbrush, local: true },
  { to: cloudPath, label: 'Cloud', icon: Cloud, local: true },
  { to: '/app/settings/public-site', label: 'Public site', icon: Globe, local: false },
  { to: '/app/settings/passkeys', label: 'Passkeys', icon: KeyRound, local: false },
  { to: '/app/settings/agent', label: 'Agent', icon: BotMessageSquare, local: true },
  { to: '/app/settings/mcp', label: 'MCP', icon: Bot, local: true },
  { to: '/app/settings/plugins', label: 'Plugins', icon: Plug, local: false },
  { to: '/app/settings/faces', label: 'Face recognition', icon: ScanFace, local: false },
] as const;

export const Route = createFileRoute('/app/settings')({
  beforeLoad: ({ context, location }) => {
    if (
      desktop &&
      location.pathname !== '/app/settings' &&
      !settings.some(({ to, local }) => local && to === location.pathname)
    ) {
      throw redirect({ to: cloudPath, replace: true });
    }
    if (!desktop?.pending && !context.session) {
      throw redirect({ to: '/app/login', search: { redirect: location.href } });
    }
  },
  component: SettingsLayout,
});

function SettingsLayout() {
  const narrow = useNarrowWorkspace();
  const hasSection = useChildMatches({ select: (matches) => matches.length > 0 });
  if (desktop?.pending) {
    return <Outlet />;
  }
  if (!narrow && !hasSection) {
    return <Navigate to="/app/settings/mcp" replace />;
  }

  return (
    <WorkspaceSplitLayout>
      {(!narrow || !hasSection) && <SettingsMenu narrow={narrow} />}
      {hasSection && (
        <section className="flex min-h-0 min-w-0 flex-col overflow-clip bg-card md:bg-transparent md:p-3">
          {narrow && (
            <Link
              className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'mt-3 ml-2 w-fit')}
              to="/app/settings"
            >
              <ArrowLeft aria-hidden="true" />
              Settings
            </Link>
          )}
          <div
            data-slot="workspace-pane"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-card md:rounded-2xl"
          >
            <Outlet />
          </div>
        </section>
      )}
    </WorkspaceSplitLayout>
  );
}

function SettingsMenu({ narrow }: { narrow: boolean }) {
  const navigate = Route.useNavigate();
  const onCloudPage = useRouterState({ select: (state) => state.location.pathname === cloudPath });
  return (
    <aside className="grid min-h-0 content-start gap-6 overflow-y-auto px-4 py-5 md:px-5 md:py-7">
      <div className="grid gap-5">
        {narrow ? (
          <Link
            className={buttonVariants({ variant: 'ghost', className: 'w-fit' })}
            to={MAIN_KNOWLEDGE_PATH}
          >
            <ArrowLeft aria-hidden="true" />
            Menu
          </Link>
        ) : (
          <WorkspaceBack>
            <Link
              className={buttonVariants({ variant: 'ghost', className: 'w-fit' })}
              to="/app/pages"
              replace
            >
              <ArrowLeft aria-hidden="true" />
              Back to Pages
            </Link>
          </WorkspaceBack>
        )}
        <strong className="px-2 font-semibold text-xl tracking-tight">Settings</strong>
      </div>
      <nav aria-label="Settings" className="grid gap-1 text-muted-foreground">
        {settings.map(({ to, label, icon: Icon, local }) => {
          if (to === '/app/settings/agent' && !hasDesktopAgent()) {
            return null;
          }
          if (desktop && !local) {
            return (
              <Button
                key={to}
                variant="ghost"
                title="Open Cloud settings"
                className="w-full justify-start opacity-60 focus-visible:opacity-100 max-md:min-h-11 max-md:text-base"
                onClick={() => {
                  if (!onCloudPage) {
                    void navigate({ to: cloudPath });
                  }
                }}
              >
                <Icon aria-hidden="true" />
                {label}
                <Cloud className="ml-auto" aria-hidden="true" />
              </Button>
            );
          }
          return (
            <Link
              key={to}
              to={to}
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'w-full justify-start max-md:min-h-11 max-md:text-base',
              )}
              activeProps={{ className: 'bg-muted text-foreground' }}
              activeOptions={{ exact: true }}
            >
              <Icon aria-hidden="true" />
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
