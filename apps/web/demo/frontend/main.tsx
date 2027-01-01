import './style.css';
import { QueryClient } from '@tanstack/react-query';
import { ErrorComponent, type ErrorComponentProps, useNavigate } from '@tanstack/react-router';
import { DemoIntroduction } from './introduction';
import {
  DEMO_WRITE_DENIED_EVENT,
  DemoNoticeDialog,
  DemoWriteNotice,
  demoFetch,
} from './write-notice';

// Install before either API client initializes, including the account client.
const writeNotices = new EventTarget();
const browser: Window = window;
const fetch = browser.fetch.bind(browser);
browser.fetch = (...args) => {
  const returnFocus = document.activeElement;
  return demoFetch({
    fetch,
    onWriteDenied: () =>
      writeNotices.dispatchEvent(new CustomEvent(DEMO_WRITE_DENIED_EVENT, { detail: returnFocus })),
  })(...args);
};

const { Route } = await import('#frontend/routes/__root.tsx');
const { apiKeysQueryKey } = await import('#frontend/queries/api-keys.ts');
// Account screens load protected APIs. Explain their denial without changing those screens.
const Workspace = Route.options.component!;
const introductionTrigger = document.getElementById('demo-introduction-trigger');
Route.update({ component: DemoWorkspace, errorComponent: DemoRouteError });
const { mountDashboard } = await import('#frontend/mount.tsx');
const queryClient = new QueryClient();
// The demo has no credential controller or personal syncs.
queryClient.setQueryDefaults(apiKeysQueryKey, { initialData: { items: [] }, enabled: false });
mountDashboard(queryClient);

function DemoWorkspace() {
  return (
    <>
      <Workspace />
      <DemoWriteNotice events={writeNotices} />
      {introductionTrigger && <DemoIntroduction triggerContainer={introductionTrigger} />}
    </>
  );
}

function DemoRouteError(props: ErrorComponentProps) {
  const navigate = useNavigate();
  if (!props.error.message.startsWith('This public demo is read-only.')) {
    return <ErrorComponent {...props} />;
  }
  return (
    <DemoNoticeDialog open onClose={() => void navigate({ to: '/app/pages', replace: true })} />
  );
}
