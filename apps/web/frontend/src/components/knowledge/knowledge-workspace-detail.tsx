import type { ReactNode } from 'react';
import { useNarrowWorkspace } from '../../lib/hooks/use-narrow-workspace';
import { useKnowledgeWorkspace } from './knowledge-workspace';

export function KnowledgeWorkspaceDetail({ children }: { children: ReactNode }) {
  const narrow = useNarrowWorkspace();
  const { collapsed } = useKnowledgeWorkspace();
  return (
    <section
      hidden={narrow && !collapsed}
      className="flex min-h-0 min-w-0 flex-col overflow-clip overscroll-none md:p-3"
    >
      <div
        data-slot="workspace-pane"
        className="flex min-h-0 flex-1 flex-col overflow-clip bg-card [--preview-width:clamp(28rem,40%,56rem)] md:rounded-2xl"
      >
        {children}
      </div>
    </section>
  );
}
