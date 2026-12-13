import {
  MAX_COLLECTION_TITLE_LENGTH,
  MEMBER_TYPES,
  type MemberType,
} from '@context-use/context-use/client';
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { KnowledgeSidebar } from '../components/knowledge/knowledge-sidebar';
import { KnowledgeWorkspace } from '../components/knowledge/knowledge-workspace';
import { KnowledgeWorkspaceDetail } from '../components/knowledge/knowledge-workspace-detail';

export const Route = createFileRoute('/app/collections')({
  validateSearch: (search: Record<string, unknown>): { q?: string; memberType?: MemberType } => ({
    memberType: MEMBER_TYPES.find((type) => type === search.memberType),
    q:
      typeof search.q === 'string'
        ? search.q.trim().slice(0, MAX_COLLECTION_TITLE_LENGTH) || undefined
        : undefined,
  }),
  beforeLoad: ({ context, location }) => {
    if (!context.session) {
      throw redirect({ to: '/app/login', search: { redirect: location.href } });
    }
  },
  component: CollectionsLayout,
});

function CollectionsLayout() {
  const { profile } = Route.useRouteContext();
  if (!profile) {
    return null;
  }
  return (
    <KnowledgeWorkspace>
      <KnowledgeSidebar profile={profile} />
      <KnowledgeWorkspaceDetail>
        <Outlet />
      </KnowledgeWorkspaceDetail>
    </KnowledgeWorkspace>
  );
}
