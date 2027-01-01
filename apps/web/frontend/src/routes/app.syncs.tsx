import { buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { createFileRoute, Link, Outlet, redirect, useRouterState } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import {
  CollectionToolbar,
  CreateResourceLink,
} from '../components/knowledge/collection-workspace';
import { KnowledgeSidebar } from '../components/knowledge/knowledge-sidebar';
import {
  KnowledgeWorkspace,
  useKnowledgeWorkspace,
} from '../components/knowledge/knowledge-workspace';
import { KnowledgeWorkspaceDetail } from '../components/knowledge/knowledge-workspace-detail';
import { KnowledgeWorkspaceHeader } from '../components/knowledge/knowledge-workspace-header';
import { WorkspaceBack } from '../components/knowledge/workspace-history';

export const Route = createFileRoute('/app/syncs')({
  beforeLoad: ({ context, location }) => {
    if (!context.session) {
      throw redirect({ to: '/app/login', search: { redirect: location.href } });
    }
  },
  component: SyncsLayout,
});
function SyncsLayout() {
  const { profile } = Route.useRouteContext();
  const { collapsed } = useKnowledgeWorkspace();
  const index = useRouterState({
    select: (state) => state.location.pathname.replace(/\/$/, '') === '/app/syncs',
  });
  if (!profile) {
    return null;
  }
  return (
    <KnowledgeWorkspace>
      <KnowledgeSidebar profile={profile} />
      <KnowledgeWorkspaceDetail>
        {index ? (
          <CollectionToolbar title="Syncs" search={null}>
            <CreateResourceLink createTo="/app/syncs/new" createLabel="Add a sync" />
          </CollectionToolbar>
        ) : (
          <KnowledgeWorkspaceHeader className={cn(collapsed && 'pl-14')}>
            <WorkspaceBack>
              <Link
                replace
                to="/app/syncs"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
              >
                <ArrowLeft aria-hidden="true" />
                All syncs
              </Link>
            </WorkspaceBack>
          </KnowledgeWorkspaceHeader>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto px-5 py-8 md:px-8">
          <div className="mx-auto w-full max-w-4xl">
            <Outlet />
          </div>
        </main>
      </KnowledgeWorkspaceDetail>
    </KnowledgeWorkspace>
  );
}
