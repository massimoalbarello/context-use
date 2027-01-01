import { expect, spyOn, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session } from '../src/lib/auth';
import * as clients from '../src/queries/connected-clients';
import { profileQueryOptions } from '../src/queries/profile';
import { sessionQueryOptions } from '../src/queries/session';
import { routeTree } from '../src/routeTree.gen';

const cloud = '/app/settings/clients';
const fieldLength = 43;
const request = { challenge: 'a'.repeat(fieldLength), state: 'b'.repeat(fieldLength) };
const link = (requestedAt = Date.now()) =>
  `${cloud}?${new URLSearchParams(request)}&requestedAt=${requestedAt}`;

async function renderCloud(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const now = new Date();
  const session: Session = {
    session: {
      id: 'browser',
      token: 'token',
      userId: 'owner',
      expiresAt: new Date('2099-01-01'),
      createdAt: now,
      updatedAt: now,
    },
    user: {
      id: 'owner',
      name: 'Owner',
      email: 'owner@example.com',
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    },
  };
  client.setQueryData(sessionQueryOptions.queryKey, session);
  client.setQueryData(profileQueryOptions.queryKey, null);
  const sessions = spyOn(clients.clientsQuery, 'queryFn').mockImplementation(() =>
    Promise.resolve([session.session]),
  );
  const approve = spyOn(clients, 'authorizeDesktop').mockResolvedValue('transfer-code');
  const router = createRouter({
    routeTree,
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return {
    router,
    approve,
    user: userEvent.setup(),
    [Symbol.dispose]() {
      cleanup();
      client.clear();
      sessions.mockRestore();
      approve.mockRestore();
    },
  };
}

test('Cloud consumes a pairing link once and shows only the transfer code after approval', async () => {
  using world = await renderCloud(link());
  const approve = await screen.findByRole('button', { name: 'Approve desktop' });
  await waitFor(() => expect(world.router.history.location.href).toBe(cloud));
  expect(world.router.history.length).toBe(1);
  expect(world.approve).not.toHaveBeenCalled();
  await world.user.click(approve);
  expect((await screen.findByLabelText('One-time code')).getAttribute('value')).toBe(
    'transfer-code',
  );
  expect(world.approve).toHaveBeenCalledWith(request);
  expect(screen.queryByText('Connect Context Use Desktop')).toBeNull();
  await world.user.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByLabelText('One-time code')).toBeNull();
  expect(screen.getByText('Connected clients')).toBeTruthy();
});

test('dismissing a pairing request leaves ordinary Cloud settings on reload', async () => {
  let path: string;
  {
    using world = await renderCloud(link());
    await world.user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(world.approve).not.toHaveBeenCalled();
    expect(screen.queryByText('Connect Context Use Desktop')).toBeNull();
    path = world.router.history.location.href;
  }
  using _reopened = await renderCloud(path);
  expect(await screen.findByText('Connected clients')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Approve desktop' })).toBeNull();
});

test('opening an old pairing link does not start a new approval window', async () => {
  using world = await renderCloud(link(Date.parse('2020-01-01')));
  await waitFor(() => expect(world.router.history.location.href).toBe(cloud));
  expect(await screen.findByText('Connected clients')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Approve desktop' })).toBeNull();
  expect(world.approve).not.toHaveBeenCalled();
});
