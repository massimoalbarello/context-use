import { ContextUseBrand } from '@repo/ui/context-use-brand';
import { createFileRoute, Navigate, redirect } from '@tanstack/react-router';
import { KnowledgeMenu } from '../components/knowledge/knowledge-sidebar';
import { useNarrowWorkspace } from '../lib/hooks/use-narrow-workspace';
import { MAIN_KNOWLEDGE_PATH } from '../lib/knowledge-navigation';

export const Route = createFileRoute('/app/')({
  beforeLoad: ({ context }) => {
    if (!context.session) {
      throw redirect({ to: '/app/login', search: { redirect: MAIN_KNOWLEDGE_PATH } });
    }
  },
  component: WorkspaceEntry,
});

function WorkspaceEntry() {
  const { profile } = Route.useRouteContext();
  const narrow = useNarrowWorkspace();
  if (!narrow) {
    return <Navigate to="/app/pages" replace />;
  }
  return (
    <main data-slot="workspace" className="flex h-full flex-col bg-sidebar">
      <ContextUseBrand className="mx-3 mt-6.5 mb-4.5 min-h-10 self-start" />
      {profile && <KnowledgeMenu profile={profile} />}
    </main>
  );
}
