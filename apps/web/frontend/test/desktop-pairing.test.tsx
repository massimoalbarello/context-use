import { expect, spyOn, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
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

async function renderCloud({
  path,
  firstLoad,
}: {
  path: string;
  firstLoad?: typeof clients.clientsQuery.queryFn;
}) {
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
  let browser: clients.ConnectedClient = {
    id: session.session.id,
    createdAt: now,
    current: true,
    name: null,
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
  };
  const rename = spyOn(clients, 'renameClient').mockImplementation(({ id, name }) => {
    expect(id).toBe(browser.id);
    browser = { ...browser, name };
    return Promise.resolve();
  });
  const sessions = spyOn(clients.clientsQuery, 'queryFn').mockImplementation(() =>
    Promise.resolve([browser]),
  );
  if (firstLoad) {
    sessions.mockImplementationOnce(firstLoad);
  }
  const approve = spyOn(clients, 'authorizeClient').mockResolvedValue('transfer-code');
  const router = createRouter({
    routeTree,
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  // biome-ignore lint/nursery/useAwaitThenable: React act intentionally returns a thenable.
  await act(async () => {
    await router.load();
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return {
    router,
    rename,
    approve,
    user: userEvent.setup(),
    [Symbol.dispose]() {
      cleanup();
      client.clear();
      sessions.mockRestore();
      approve.mockRestore();
      rename.mockRestore();
    },
  };
}

test('only another client can be disconnected and cancellation leaves it connected', async () => {
  using revoke = spyOn(clients, 'disconnect')
    .mockRejectedValueOnce(new Error('Passkey cancelled'))
    .mockResolvedValue(undefined);
  using world = await renderCloud({
    path: cloud,
    firstLoad: () =>
      Promise.resolve([
        { id: 'browser', createdAt: new Date(), current: true, name: null, userAgent: null },
        {
          id: 'other',
          createdAt: new Date(),
          current: false,
          name: 'Other client',
          userAgent: null,
        },
      ]),
  });
  const button = await screen.findByRole('button', { name: 'Disconnect' });
  expect(screen.getByText('This client')).toBeTruthy();
  await world.user.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe('Passkey cancelled');
  expect(screen.getByText('Other client')).toBeTruthy();
  await world.user.click(button);
  expect(revoke.mock.calls[0]?.[0]).toBe('other');
  await waitFor(() => expect(screen.queryByText('Other client')).toBeNull());
  expect(screen.getByText('This client')).toBeTruthy();
});

test('a failed client list can be retried without leaving Cloud', async () => {
  using world = await renderCloud({
    path: cloud,
    firstLoad: () => Promise.reject(new Error('Offline')),
  });
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.getByLabelText('Instance URL')).toBeTruthy();
  await world.user.click(retry);
  expect(await screen.findByText('This client')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('Cloud consumes a pairing link once and shows only the transfer code after approval', async () => {
  using world = await renderCloud({ path: link() });
  const approve = await screen.findByRole('button', { name: 'Approve client' });
  await waitFor(() => expect(world.router.history.location.href).toBe(cloud));
  expect(world.router.history.length).toBe(1);
  expect(world.approve).not.toHaveBeenCalled();
  await world.user.click(approve);
  expect((await screen.findByLabelText('One-time code')).getAttribute('value')).toBe(
    'transfer-code',
  );
  expect(world.approve).toHaveBeenCalledWith(request);
  expect(screen.queryByText('Connect a client')).toBeNull();
  await world.user.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByLabelText('One-time code')).toBeNull();
  expect(screen.getByText('Connected clients')).toBeTruthy();
});

test('dismissing a pairing request leaves ordinary Cloud settings on reload', async () => {
  let path: string;
  {
    using world = await renderCloud({ path: link() });
    await world.user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(world.approve).not.toHaveBeenCalled();
    expect(screen.queryByText('Connect a client')).toBeNull();
    path = world.router.history.location.href;
  }
  using _reopened = await renderCloud({ path });
  expect(await screen.findByText('Connected clients')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Approve client' })).toBeNull();
});

test('opening an old pairing link does not start a new approval window', async () => {
  using world = await renderCloud({ path: link(Date.parse('2020-01-01')) });
  await waitFor(() => expect(world.router.history.location.href).toBe(cloud));
  expect(await screen.findByText('Connected clients')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Approve client' })).toBeNull();
  expect(world.approve).not.toHaveBeenCalled();
});

test('Cloud gives unnamed sessions readable defaults and lets the current device be renamed', async () => {
  using world = await renderCloud({ path: cloud });
  expect(await screen.findByText('Chrome on macOS')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  const rename = () => world.user.click(screen.getByRole('button', { name: 'Rename' }));
  const input = () => screen.getByRole('textbox', { name: 'Client name' });
  const save = () => world.user.click(screen.getByRole('button', { name: 'Save client' }));
  await rename();
  await world.user.clear(input());
  await save();
  expect(await screen.findByText('Enter a name for this client.')).toBeTruthy();
  await world.user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(world.rename).not.toHaveBeenCalled();
  await rename();
  expect(input()).toMatchObject({ value: 'Chrome on macOS' });
  await world.user.clear(input());
  await world.user.type(input(), '  Office  ');
  world.rename.mockRejectedValueOnce(new Error('Could not rename.'));
  await save();
  expect(await screen.findByText('Could not rename.')).toBeTruthy();
  expect(input()).toMatchObject({ value: '  Office  ' });
  await save();
  expect(await screen.findByText('Office')).toBeTruthy();
  expect(screen.getByText(/This client/)).toBeTruthy();
});
