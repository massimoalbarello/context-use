import { afterEach, expect, test } from 'bun:test';
import '../support/dom';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, within } from '@testing-library/react';
import { SyncPreview } from '../../src/components/syncs/sync-preview';
import { providerFixture } from './fixture';

afterEach(cleanup);

test('previews distinguish authorization from a pause and show the latest completed sync', async () => {
  const provider = providerFixture();
  provider.oauthApp.configured = true;
  provider.account = { name: 'octocat', status: 'error' };
  const latest = '2025-03-02T10:15:00.000Z';
  const sync = provider.syncs[0]!;
  sync.state = 'paused';
  sync.lastSyncedAt = latest;
  provider.syncs.push({ ...sync, key: 'older', lastSyncedAt: '2025-03-02T11:00:00.000+01:00' });
  const manual = providerFixture();
  manual.oauthApp.configured = true;
  manual.name = 'Manual';
  manual.account.status = 'connected';
  manual.syncs[0]!.state = 'paused';
  const root = createRootRoute({
    component: () => (
      <>
        <SyncPreview provider={provider} />
        <SyncPreview provider={manual} />
        <SyncPreview provider={{ ...providerFixture(), name: 'New provider' }} />
      </>
    ),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await router.load();
  const view = render(<RouterProvider router={router} />);
  const failed = await view.findByRole('link', { name: /GitHub.*Check authorization.*Paused/ });
  expect(failed.getAttribute('href')).toContain('tab=sync');
  expect(within(failed).getByText('Last successful sync')).toBeTruthy();
  expect(within(failed).getByRole('time').getAttribute('datetime')).toBe(latest);
  expect(view.getByRole('link', { name: /Manual.*Authorized.*Paused.*Not yet/ })).toBeTruthy();
  expect(
    view.getByRole('link', { name: /New provider.*App setup needed/ }).getAttribute('href'),
  ).toContain('tab=authorization');
});
