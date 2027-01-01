import { cn } from '@repo/ui/class-names';
import type { ComponentProps } from 'react';

export function WorkspaceSplitLayout({ className, ...props }: ComponentProps<'main'>) {
  return (
    <main
      data-slot="workspace"
      className={cn(
        'grid h-full min-h-0 grid-rows-[minmax(0,1fr)] overflow-clip overscroll-none bg-sidebar md:grid-cols-[20rem_minmax(0,1fr)] md:grid-rows-none',
        className,
      )}
      {...props}
    />
  );
}
