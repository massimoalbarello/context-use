import { App, type AppEventMap, applyDocumentTheme } from '@modelcontextprotocol/ext-apps';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { launchResource, McpAppClient } from './client';
import { resourceQueryKey } from './queries';
import { ResourceViewer } from './resource-viewer';
import { WidgetLoading } from './widget-loading';
import '../styles.css';

const app = new App({ name: 'Context Use', version: '1.0.0' }, {}, { autoResize: false });
const client = new McpAppClient(app);
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});
const root = createRoot(document.getElementById('root')!);
let connected = false;
let input: AppEventMap['toolinput'] | undefined;
let received: AppEventMap['toolresult'] | undefined;
function renderResult() {
  if (!connected || !received) {
    return;
  }
  const { address, page, notice } = launchResource({ result: received, input });
  if (page) {
    queryClient.setQueryData(resourceQueryKey(page.value.address), page);
  }
  root.render(
    <QueryClientProvider client={queryClient}>
      <ResourceViewer
        key={address ?? notice}
        client={client}
        initialAddress={address}
        initialNotice={notice}
      />
    </QueryClientProvider>,
  );
}
function theme(value?: string) {
  if (value === 'dark' || value === 'light') {
    applyDocumentTheme(value);
    document.documentElement.classList.toggle('dark', value === 'dark');
  }
}
theme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
app.onhostcontextchanged = (context) => theme(context.theme);
app.addEventListener('toolinput', (params) => {
  input = params;
});
app.addEventListener('toolresult', (result) => {
  received = result;
  renderResult();
});
root.render(
  <main className="mx-auto max-w-3xl p-4 sm:p-6">
    <WidgetLoading label="Loading Context Use" />
  </main>,
);
app
  .connect()
  .then(() => {
    connected = true;
    theme(app.getHostContext()?.theme);
    renderResult();
  })
  .catch((error: unknown) => {
    root.render(
      <p role="alert" className="p-6">
        Could not connect to Context Use. Reopen this app to try again.{' '}
        {error instanceof Error ? error.message : ''}
      </p>,
    );
  });
