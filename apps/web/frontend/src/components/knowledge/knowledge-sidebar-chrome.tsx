import { Button, buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { ContextUseBrand } from '@repo/ui/context-use-brand';
import { createLink, Link } from '@tanstack/react-router';
import { ArrowLeft, Menu, Settings } from 'lucide-react';
import type { ComponentProps } from 'react';
import { desktop } from '../../lib/desktop';
import { useNarrowWorkspace } from '../../lib/hooks/use-narrow-workspace';
import type { KnowledgeProfile } from '../../queries/profile';
import { SignOutButton } from '../auth/sign-out-button';
import { EntityAvatar } from '../entities/entity-link';
import { useKnowledgeWorkspace } from './knowledge-workspace';
import { useWorkspaceBack } from './workspace-history';

// The route still belongs to the source tab while a linked resource fills the workspace.
export const DestinationLink = createLink(function Destination({
  current,
  ...props
}: ComponentProps<'a'> & { current?: boolean }) {
  const active = current ?? props['aria-current'] === 'page';
  return (
    <a
      {...props}
      aria-current={active ? 'page' : undefined}
      data-status={active ? 'active' : undefined}
    />
  );
});

export function KnowledgeSidebarHeader() {
  const { collapsed, toggleSidebar } = useKnowledgeWorkspace();
  const back = useWorkspaceBack();
  const narrow = useNarrowWorkspace();

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-between gap-3',
        collapsed
          ? 'absolute top-4.5 left-3 items-center justify-center sm:left-5 md:top-7.5 md:left-7'
          : 'px-3 pt-6.5 pb-4.5 md:pt-7.5',
      )}
    >
      <ContextUseBrand className={cn(collapsed && 'hidden')} />
      {!collapsed && back && (
        <Button
          className="ml-auto shrink-0"
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Go back"
          title="Go back"
          onClick={() => {
            if (narrow) {
              toggleSidebar();
            }
            back.goBack();
          }}
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
      )}
      <Button
        className="size-10 shrink-0 [&_svg]:size-5"
        type="button"
        variant="muted"
        size="icon-lg"
        aria-label={collapsed ? 'Open sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        onClick={toggleSidebar}
      >
        <Menu aria-hidden="true" />
      </Button>
    </div>
  );
}

export function KnowledgeSidebarFooter({
  profile,
  onNavigate,
}: {
  profile: KnowledgeProfile;
  onNavigate?: () => void;
}) {
  return (
    <footer className="flex shrink-0 items-center gap-2 px-3 py-3">
      <Link
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 hover:bg-card"
        onClick={onNavigate}
        to="/app/entities/$id"
        params={{ id: profile.selfEntity.readableId }}
      >
        <EntityAvatar entity={profile.selfEntity} className="size-8" />
        <span className="grid min-w-0 leading-tight">
          <strong className="truncate font-medium text-xs">{profile.selfEntity.name}</strong>
          <small className="truncate text-[0.68rem] text-muted-foreground">Your entity</small>
        </span>
      </Link>
      <Link
        className={buttonVariants({ variant: 'ghost', size: 'icon' })}
        onClick={onNavigate}
        to="/app/settings"
        aria-label="Settings"
        title="Settings"
      >
        <Settings aria-hidden="true" />
      </Link>
      {!desktop && <SignOutButton />}
    </footer>
  );
}
