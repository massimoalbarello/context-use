import { afterEach, expect, spyOn, test } from 'bun:test';
import '../support/dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddApiSync } from '../../src/components/syncs/add-api-sync';
import { ShortcutInstall } from '../../src/components/syncs/assets-shortcut';

afterEach(cleanup);

test('setup creates a dedicated key on demand, copies one value and keeps the download public', async () => {
  const user = userEvent.setup({ document });
  const apiKey = '01991f43-0c00-7000-8000-000000000041';
  const client = new QueryClient();
  const names: string[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (...args: Parameters<typeof globalThis.fetch>) => {
        const request = new Request(...args);
        expect(request.method).toBe('POST');
        expect(new URL(request.url).pathname).toBe('/api/api-keys');
        const body = await request.json();
        expect(body).toEqual({ name: 'Travel photos', changeMessage: expect.any(String) });
        const { name } = body;
        names.push(name);
        return Response.json(
          {
            key: { name, readableId: 'test', createdAt: new Date(), revokedAt: null },
            apiKey,
          },
          { status: 201 },
        );
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <AddApiSync setup="shortcut" onDone={() => {}} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  try {
    await router.load();
    const view = render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await user.click(await view.findByRole('button', { name: /Context Use Assets/ }));
    const input = await view.findByLabelText('Sync name');
    expect((input as HTMLInputElement).value).toContain('Assets');
    await user.clear(input);
    await user.type(input, 'Travel photos');
    expect(names).toEqual([]);
    await user.click(view.getByRole('button', { name: 'Create sync' }));
    await user.click(await view.findByRole('button', { name: 'Copy setup value' }));
    expect(names).toEqual(['Travel photos']);
    expect(JSON.parse(await navigator.clipboard.readText())).toEqual({
      origin: location.origin,
      apiKey,
    });
    const link = view.getByRole('link', { name: 'Download shortcut' });
    expect(link.getAttribute('href')).toBe('/shortcuts/context-use.shortcut');
    expect(link.getAttribute('download')).toBe('context-use.shortcut');
    expect(
      view.getByRole('link', { name: 'Download Context Use icon' }).getAttribute('download'),
    ).toBe('context-use.png');
    expect(document.body.innerHTML).not.toContain(apiKey);
    await user.click(view.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(view.queryByRole('dialog')).toBeNull());
    await user.click(view.getByRole('button', { name: /Context Use Assets/ }));
    expect(((await view.findByLabelText('Sync name')) as HTMLInputElement).value).toContain(
      'Assets',
    );
    expect(view.queryByRole('link', { name: 'Download shortcut' })).toBeNull();
    expect(names).toHaveLength(1);
  } finally {
    fetch.mockRestore();
    client.clear();
  }
});

test('clipboard denial allows a manual copy without issuing another key', async () => {
  const user = userEvent.setup({ document });
  const clipboard = spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Denied'));
  try {
    const view = render(<ShortcutInstall apiKey="private value" />);
    expect(view.getByRole('link', { name: 'Download shortcut' }).getAttribute('href')).toBe(
      '/shortcuts/context-use.shortcut',
    );
    expect(view.queryByLabelText('Setup value')).toBeNull();
    await user.click(view.getByRole('button', { name: 'Copy setup value' }));
    expect(((await view.findByLabelText('Setup value')) as HTMLInputElement).value).toBe(
      JSON.stringify({ origin: location.origin, apiKey: 'private value' }),
    );
  } finally {
    clipboard.mockRestore();
  }
});
