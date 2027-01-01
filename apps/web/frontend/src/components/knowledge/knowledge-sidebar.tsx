import { buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui/popover';
import { Link } from '@tanstack/react-router';
import {
  Bot,
  Cloud,
  Download,
  FileInput,
  FileText,
  History,
  Image,
  RefreshCw,
  Table2,
  Users,
} from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { availableInWorkspace, hasDesktopAgent } from '../../lib/desktop';
import type { KnowledgeProfile } from '../../queries/profile';
import { AgentDownload } from './agent-download';
import {
  DestinationLink,
  KnowledgeSidebarFooter,
  KnowledgeSidebarHeader,
} from './knowledge-sidebar-chrome';
import { useKnowledgeWorkspace } from './knowledge-workspace';
import { useResourceSelection } from './resource-navigation';

const destinations = [
  { to: '/app/agent', label: 'Agent', icon: Bot },
  { to: '/app/history', label: 'History', icon: History },
  { to: '/app/syncs', label: 'Syncs', icon: RefreshCw },
  { to: '/app/collections', label: 'Collections', icon: Table2 },
  { to: '/app/entities', kind: 'entity', label: 'Entities', icon: Users },
  { to: '/app/pages', kind: 'page', label: 'Pages', icon: FileText },
  { to: '/app/assets', kind: 'asset', label: 'Assets', icon: Image },
  { to: '/app/records', kind: 'record', label: 'Records', icon: FileInput },
] as const;

const row = 'flex items-center gap-3 rounded-xl px-3 py-3 font-medium text-muted-foreground';

function LocalSyncs({ children, onNavigate }: { children: ReactNode; onNavigate?: () => void }) {
  return (
    <Popover>
      <PopoverTrigger className={cn(row, 'opacity-60 hover:bg-accent aria-expanded:bg-muted')}>
        {children}
        <Cloud className="ml-auto size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="start"
        aria-label="Syncs"
        className="grid w-72 gap-3 p-4 text-sm"
      >
        <p>Create your own Context Use cloud instance to sync data from your connected accounts.</p>
        <Link
          onClick={onNavigate}
          to="/app/settings/clients"
          className={buttonVariants({ variant: 'outline' })}
        >
          Open Cloud settings
        </Link>
      </PopoverContent>
    </Popover>
  );
}

export function KnowledgeSidebar({ profile }: { profile: KnowledgeProfile }) {
  const { collapsed } = useKnowledgeWorkspace();
  return (
    <aside
      className={cn('flex min-h-0 flex-col overflow-hidden', collapsed && 'z-40 overflow-visible')}
      data-collapsed={collapsed}
    >
      <KnowledgeSidebarHeader />
      {!collapsed && <KnowledgeMenu profile={profile} />}
    </aside>
  );
}

export function KnowledgeMenu({ profile }: { profile: KnowledgeProfile }) {
  const { narrow, expanded, selection } = useResourceSelection();
  const { collapsed, toggleSidebar } = useKnowledgeWorkspace();
  const onNavigate = narrow && !collapsed ? toggleSidebar : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <nav aria-label="Workspace" className="grid shrink-0 gap-1 px-3 py-2">
        {destinations.map((destination) => {
          const { to, label, icon: Icon } = destination;
          const current = expanded
            ? 'kind' in destination && destination.kind === selection?.kind
            : undefined;
          const available = availableInWorkspace(to);
          if (!available && to !== '/app/syncs' && !current) {
            return null;
          }
          const content = (
            <>
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </>
          );
          if (to === '/app/agent' && !hasDesktopAgent()) {
            return (
              <Popover key={to}>
                <PopoverTrigger
                  className={cn(row, 'opacity-60 hover:bg-accent aria-expanded:bg-muted')}
                >
                  {content}
                  <Download className="ml-auto size-4" aria-hidden="true" />
                </PopoverTrigger>
                <PopoverContent
                  side="right"
                  align="start"
                  aria-label="Download Context Use Desktop"
                  className="w-52 p-1.5"
                >
                  <AgentDownload />
                </PopoverContent>
              </Popover>
            );
          }
          return (
            <Fragment key={to}>
              {available || current ? (
                <DestinationLink
                  current={current}
                  disabled={!available}
                  to={to}
                  search={{}}
                  className={cn(
                    row,
                    'hover:bg-accent hover:text-foreground data-[status=active]:bg-card data-[status=active]:text-foreground data-[status=active]:shadow-sm',
                  )}
                  activeProps={{}}
                  activeOptions={{ includeSearch: false }}
                  onClick={onNavigate}
                >
                  {content}
                </DestinationLink>
              ) : (
                <LocalSyncs onNavigate={onNavigate}>{content}</LocalSyncs>
              )}
              {to === '/app/syncs' && <hr className="mx-3 my-2 border-primary/30 opacity-50" />}
            </Fragment>
          );
        })}
      </nav>
      <div className="flex-1" />
      <KnowledgeSidebarFooter profile={profile} onNavigate={onNavigate} />
    </div>
  );
}
