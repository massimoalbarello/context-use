import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { type ReactNode, useRef } from 'react';
import { knowledgeResourceFromPath } from '../../lib/knowledge-navigation';
import {
  type ResourceSearch,
  type ResourceSelection,
  resourceSearch,
} from '../../lib/resource-selection';
import { AssetDetail } from '../assets/asset-detail';
import { EntityDetail } from '../entities/entity-detail';
import { KnowledgePageDetail } from '../pages/page-detail';
import { RecordDetail } from '../records/record-detail';
import { useKnowledgeWorkspace } from './knowledge-workspace';
import { KnowledgeWorkspaceHeader } from './knowledge-workspace-header';
import { ResourceNavigation, useResourceSelection } from './resource-navigation';
import { ResourcePreviewPanel } from './resource-preview-panel';
import { ResourceScrollArea } from './resource-scroll-area';
import { useWorkspaceBack } from './workspace-history';

function focusExpandedResource(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
}

export function ExpandedResource({
  children,
  onBack,
}: {
  children: ReactNode;
  onBack: () => void;
}) {
  const back = useWorkspaceBack();
  const browsing =
    !back ||
    (!resourceSearch(back.previous.search).expanded &&
      !knowledgeResourceFromPath(back.previous.pathname));
  const { collapsed } = useKnowledgeWorkspace();
  return (
    <section
      className="absolute inset-0 flex min-h-0 flex-col overflow-clip"
      aria-label="Expanded resource"
      tabIndex={-1}
      ref={focusExpandedResource}
    >
      <KnowledgeWorkspaceHeader className={cn(collapsed && 'pl-14')}>
        <Button type="button" variant="ghost" size="sm" onClick={back?.goBack ?? onBack}>
          <ArrowLeft aria-hidden="true" />
          {browsing ? 'Back to browsing' : 'Back'}
        </Button>
      </KnowledgeWorkspaceHeader>
      <ResourceScrollArea>{children}</ResourceScrollArea>
    </section>
  );
}

export function ResourceBrowser({
  children,
  toolbar,
  from,
}: {
  children: ReactNode;
  toolbar?: ReactNode;
  from:
    | '/app/agent'
    | '/app/collections/$id'
    | '/app/entities'
    | '/app/pages'
    | '/app/assets'
    | '/app/records';
}) {
  const { narrow, state, selection, expanded } = useResourceSelection();
  const navigate = useNavigate({ from });
  const browsing = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  function select(next: ResourceSelection & Pick<ResourceSearch, 'view'>) {
    if (!selection) {
      origin.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    void navigate({
      search: (previous) => ({
        // Agent can switch from a collection preview, whose filters belong to that preview.
        ...(from === '/app/agent' ? {} : previous),
        resource: next.kind,
        resourceId: next.readableId,
        expanded:
          state.expanded || narrow || (next.view != null && next.view !== 'preview') || undefined,
        view: next.view,
      }),
      hash: next.fragment,
      resetScroll: false,
    });
  }
  function close() {
    void navigate({
      search: (previous) => ({
        ...previous,
        resource: undefined,
        resourceId: undefined,
        expanded: undefined,
        view: undefined,
      }),
      hash: '',
      replace: expanded,
      resetScroll: false,
    }).then(() =>
      (origin.current?.isConnected ? origin.current : browsing.current)?.focus({
        preventScroll: true,
      }),
    );
  }
  function backToBrowsing() {
    if (narrow) {
      close();
      return;
    }
    void navigate({
      search: (previous) => ({ ...previous, expanded: undefined }),
      replace: true,
      hash: '',
      resetScroll: false,
    });
  }
  function changeView({
    view,
    hash,
  }: {
    view: 'preview' | 'links' | 'revisions' | 'metadata';
    hash?: string;
  }) {
    void navigate({ search: (previous) => ({ ...previous, view }), hash, resetScroll: false });
  }
  return (
    <ResourceNavigation value={{ selection, onSelect: select }}>
      <div className="flex size-full min-h-0 flex-col overflow-clip">
        <div className="shrink-0" hidden={expanded}>
          {toolbar}
        </div>
        <div className="relative min-h-0 flex-1 overflow-clip">
          <div
            className={cn('size-full', expanded && 'hidden')}
            aria-hidden={expanded || undefined}
            ref={browsing}
            tabIndex={-1}
          >
            {children}
          </div>
          {selection &&
            (expanded ? (
              <ExpandedResource
                key={`${selection.kind}:${selection.readableId}`}
                onBack={backToBrowsing}
              >
                {selection.kind === 'entity' && (
                  <EntityDetail id={selection.readableId} onArchived={close} />
                )}
                {selection.kind === 'page' && (
                  <KnowledgePageDetail
                    id={selection.readableId}
                    view={state.view === 'metadata' ? undefined : state.view}
                    onViewChange={changeView}
                    onArchived={close}
                  />
                )}
                {selection.kind === 'asset' && (
                  <AssetDetail id={selection.readableId} onArchived={close} />
                )}
                {selection.kind === 'record' && (
                  <RecordDetail
                    id={selection.readableId}
                    view={state.view === 'revisions' ? undefined : state.view}
                    onViewChange={changeView}
                  />
                )}
              </ExpandedResource>
            ) : (
              <ResourcePreviewPanel
                selection={selection}
                onClose={close}
                onExpand={() => {
                  void navigate({
                    search: (previous) => ({ ...previous, expanded: true }),
                    resetScroll: false,
                  });
                }}
              />
            ))}
        </div>
      </div>
    </ResourceNavigation>
  );
}
