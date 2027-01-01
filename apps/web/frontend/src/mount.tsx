import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { desktop } from './lib/desktop';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/geist-mono';
import { ThemeProvider, useTheme } from 'next-themes';
import { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { routeTree } from './routeTree.gen';
import './styles.css';
import './components/layout/liquid-glass.css';

function createQueryClient() {
  return new QueryClient(
    desktop
      ? {
          defaultOptions: {
            queries: { networkMode: 'always' },
            mutations: { networkMode: 'always' },
          },
        }
      : undefined,
  );
}

function createApplicationRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    scrollRestoration: true,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createApplicationRouter>;
  }
}

function DesktopTheme() {
  const { theme = 'system' } = useTheme();
  useEffect(() => {
    window.contextAppearance?.setTheme(theme);
  }, [theme]);
  return null;
}

export function mountDashboard(queryClient = createQueryClient()) {
  const router = createApplicationRouter(queryClient);
  const rootElement = document.getElementById('app')!;

  if (!rootElement.innerHTML) {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <ThemeProvider attribute="class" defaultTheme="system" storageKey="context-use-theme">
        {window.contextAppearance && <DesktopTheme />}
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ThemeProvider>,
    );
  }
}
