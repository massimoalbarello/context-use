import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { desktop } from './lib/desktop';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/geist-mono';
import { ThemeProvider } from 'next-themes';
import ReactDOM from 'react-dom/client';
import { routeTree } from './routeTree.gen';
import './styles.css';

function createApplicationRouter() {
  const queryClient = new QueryClient(
    desktop
      ? {
          defaultOptions: {
            queries: { networkMode: 'always' },
            mutations: { networkMode: 'always' },
          },
        }
      : undefined,
  );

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

export function mountDashboard() {
  const router = createApplicationRouter();
  const queryClient = router.options.context!.queryClient;
  const rootElement = document.getElementById('app')!;

  if (!rootElement.innerHTML) {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <ThemeProvider attribute="class" defaultTheme="system" storageKey="context-use-theme">
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ThemeProvider>,
    );
  }
}
