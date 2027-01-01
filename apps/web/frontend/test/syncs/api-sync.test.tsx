import { expect, spyOn, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session } from '../../src/lib/auth';
import type { ApiSync } from '../../src/queries/api-keys';
import { type KnowledgeProfile, profileQueryOptions } from '../../src/queries/profile';
import { sessionQueryOptions } from '../../src/queries/session';
import { routeTree } from '../../src/routeTree.gen';
import { providerFixture } from './fixture';

test('Syncs separates setup from authorized sources and manages one-time credentials in place', async () => {
  const user = userEvent.setup();
  const TODAY = new Date('2026-09-21T12:00:00Z');
  const session: Session = {
    session: {
      id: 'session',
      token: 'test-token',
      userId: 'owner',
      expiresAt: new Date('2099-01-01'),
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    user: {
      id: 'owner',
      name: 'Owner',
      email: 'owner@example.com',
      emailVerified: true,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
  };
  const profile: KnowledgeProfile = {
    selfEntity: {
      archivedAt: null,
      publishedAt: null,
      readableId: 'owner',
      name: 'Owner',
      description: 'Workspace owner',
      entityType: 'person',
      isSelf: true,
      image: null,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(sessionQueryOptions.queryKey, session);
  client.setQueryData(profileQueryOptions.queryKey, profile);
  const items: ApiSync[] = [];
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (...args: Parameters<typeof globalThis.fetch>) => {
        const request = new Request(...args);
        const path = new URL(request.url).pathname;
        switch (`${request.method} ${path}`) {
          case 'GET /api/syncs/managed': {
            const existing = providerFixture();
            existing.id = 'gmail';
            existing.name = 'Gmail';
            existing.account.status = 'connected';
            existing.oauthApp.configured = true;
            return Response.json([existing, providerFixture()]);
          }
          case 'GET /api/api-keys':
            return Response.json({ items });
          case 'POST /api/api-keys': {
            const { name } = await request.json();
            const key = {
              name,
              readableId: 'custom',
              createdAt: TODAY.toISOString(),
              revokedAt: null,
            };
            items.push(key);
            return Response.json({ key, apiKey: 'original-secret' }, { status: 201 });
          }
          case 'POST /api/api-keys/custom/rotate':
            return Response.json({ apiKey: 'replacement-secret' });
          case 'PUT /api/api-keys/custom/revoke':
            items[0]!.revokedAt = TODAY.toISOString();
            return new Response(null, { status: 204 });
          default:
            throw new Error(`Unexpected request ${path}`);
        }
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const router = createRouter({
    routeTree,
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: ['/app/syncs'] }),
  });
  try {
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('link', { name: /Gmail.*Authorized/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /GitHub/ })).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Add a sync' }));
    expect(await screen.findByRole('link', { name: /GitHub/ })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Gmail/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Custom sync/ }));
    await user.click(await screen.findByRole('button', { name: 'Create sync' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Enter a name');
    expect(items).toHaveLength(0);
    await user.type(screen.getByLabelText('Sync name'), '  Engineering activity  ');
    await user.click(screen.getByRole('button', { name: 'Create sync' }));
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
    await screen.findByLabelText('API key');
    expect(value('Record endpoint')).toBe(`${location.origin}/api/records`);
    expect(value('Asset endpoint')).toBe(`${location.origin}/api/assets`);
    expect(value('API key')).toBe('original-secret');
    expect(items[0]?.name).toBe('Engineering activity');
    await user.click(screen.getByRole('button', { name: 'Copy API key' }));
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe('original-secret'));
    await user.click(screen.getByRole('button', { name: 'I saved the key' }));
    await user.click(
      await screen.findByRole('link', { name: /Engineering activity.*Authorized.*API/ }),
    );
    await user.click(await screen.findByRole('button', { name: 'Replace API key' }));
    expect(document.body.innerHTML).not.toContain('original-secret');
    await user.click(await screen.findByRole('button', { name: 'Replace key' }));
    await screen.findByLabelText('API key');
    expect(value('API key')).toBe('replacement-secret');
    await user.click(screen.getByText('Using Apple Shortcuts?'));
    await user.click(screen.getByRole('button', { name: 'Copy setup value' }));
    expect(JSON.parse(await navigator.clipboard.readText())).toEqual({
      origin: location.origin,
      apiKey: 'replacement-secret',
    });
    await user.click(screen.getByRole('button', { name: 'I saved the key' }));
    await user.click(screen.getByRole('button', { name: 'Revoke access' }));
    await user.click(await screen.findByRole('button', { name: 'Revoke API key' }));
    expect(await screen.findByText('Revoked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Replace API key' })).toBeNull();
    expect(document.body.innerHTML).not.toContain('replacement-secret');
    await user.click(screen.getByRole('link', { name: 'All syncs' }));
    await user.click(await screen.findByText('Revoked syncs (1)'));
    expect(await screen.findByRole('link', { name: /Engineering activity.*Revoked/ })).toBeTruthy();
  } finally {
    cleanup();
    client.clear();
    fetch.mockRestore();
  }
});
