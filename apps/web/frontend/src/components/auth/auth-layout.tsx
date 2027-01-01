import { AnimatedContextUseLogo } from '@repo/ui/animated-context-use-logo';
import { ContextUseBrand } from '@repo/ui/context-use-brand';
import type { ReactNode } from 'react';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-full grid-rows-[50dvh_1fr] lg:grid-cols-2 lg:grid-rows-1">
      <div className="dark relative lg:sticky lg:top-0 lg:h-dvh">
        <AnimatedContextUseLogo className="absolute inset-0 size-full" />
        <ContextUseBrand className="absolute top-6 left-6 z-10 text-foreground text-lg sm:top-8 sm:left-8" />
      </div>
      <section className="flex min-w-0 items-center justify-center bg-background px-6 py-12 sm:px-10 lg:px-16">
        <div className="w-full max-w-sm">
          <h1 className="font-semibold text-3xl tracking-tight sm:text-4xl">{title}</h1>
          {children}
        </div>
      </section>
    </main>
  );
}
