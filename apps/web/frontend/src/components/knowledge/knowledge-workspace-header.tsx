import { cn } from '@repo/ui/class-names';
import type { ReactNode } from 'react';
import { useKnowledgeWorkspace } from './knowledge-workspace';
import { WorkspaceBack } from './workspace-history';

export function KnowledgeWorkspaceHeader({
  title,
  children,
  overlay = false,
}: {
  title?: string;
  children?: ReactNode;
  overlay?: boolean;
}) {
  const { collapsed } = useKnowledgeWorkspace();
  return (
    <header
      className={cn('shrink-0 px-3 py-4.5 sm:px-5 md:px-8', overlay ? 'absolute z-10' : 'border-b')}
    >
      <div
        className={cn(
          'flex min-h-10 items-center gap-2 max-[360px]:gap-1 md:gap-4',
          title && 'lg:grid lg:grid-cols-[1fr_minmax(0,28rem)_1fr]',
        )}
      >
        <div
          className={cn('flex shrink-0 items-center gap-2 max-[360px]:gap-1', collapsed && 'pl-14')}
        >
          <WorkspaceBack />
          {title && (
            <h1 className="whitespace-nowrap font-semibold text-lg tracking-tight max-[360px]:text-base sm:text-2xl">
              {title}
            </h1>
          )}
        </div>
        {children}
      </div>
    </header>
  );
}
