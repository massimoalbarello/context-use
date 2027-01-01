import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConnectionForm } from '../src/components/setup/connection-form';
import type { DesktopBridge } from '../src/lib/desktop';

test('reconnecting offers browser approval for the saved instance without setup or deployment', async () => {
  const client = new QueryClient();
  const user = userEvent.setup();
  const confirm = mock(() => Promise.resolve());
  const origin = 'https://cloud.example.org';
  const bridge: DesktopBridge = {
    pending: { state: 'reconnecting', origin },
    isEmpty: () => Promise.reject(),
    deploy: () => Promise.reject(),
    connect: (address) => {
      expect(address).toBe(origin);
      return Promise.resolve('ABCD1234');
    },
    confirm,
  };
  try {
    render(
      <QueryClientProvider client={client}>
        <ConnectionForm bridge={bridge} />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText('Instance URL')).toMatchObject({ readOnly: true, value: origin });
    expect(screen.queryByRole('button', { name: /deploy/i })).toBeNull();
    expect(screen.queryByText(/setup code/i)).toBeNull();
    const name = screen.getByRole('textbox', { name: 'Client name' });
    expect(name).toMatchObject({ value: 'Context Use Desktop' });
    await user.clear(name);
    await user.type(name, '  Work laptop  ');
    await user.click(screen.getByRole('button', { name: 'Connect in browser' }));
    expect(await screen.findByText('ABCD1234')).toBeTruthy();
    await user.type(screen.getByLabelText('One-time code'), 'transfer-code');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith({ code: 'transfer-code', name: 'Work laptop' }),
    );
  } finally {
    cleanup();
    client.clear();
  }
});

for (const empty of [true, false]) {
  test(`an existing instance is offered only to an empty workspace (empty=${empty})`, async () => {
    const client = new QueryClient();
    const check = Promise.withResolvers<boolean>();
    const bridge: DesktopBridge = {
      pending: null,
      isEmpty: () => check.promise,
      connect: () => Promise.reject(),
      deploy: () => Promise.reject(),
      confirm: () => Promise.reject(),
    };
    try {
      render(
        <QueryClientProvider client={client}>
          <ConnectionForm bridge={bridge} />
        </QueryClientProvider>,
      );
      expect(
        screen.getByRole('button', { name: 'Deploy your private Context Use cloud' }),
      ).toBeTruthy();
      expect(screen.queryByLabelText('Instance URL')).toBeNull();
      check.resolve(empty);
      await waitFor(() => expect(client.isFetching()).toBe(0));
      if (empty) {
        expect(await screen.findByLabelText('Instance URL')).toBeTruthy();
      } else {
        expect(screen.queryByLabelText('Instance URL')).toBeNull();
      }
    } finally {
      cleanup();
      client.clear();
    }
  });
}
