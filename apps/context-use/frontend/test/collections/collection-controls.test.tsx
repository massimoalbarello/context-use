import { afterEach, expect, test } from 'bun:test';
import type { CollectionProperty, CollectionQuery } from '@context-use/context-use/client';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { CollectionColumnHeader } from '../../src/components/collections/collection-controls';

afterEach(cleanup);

function renderColumns(initial: CollectionQuery = {}) {
  const fields: CollectionProperty[] = [
    { type: 'category', key: 'stage', title: 'Stage', options: ['Ready', 'Done'] },
    { type: 'text', key: 'notes', title: 'Notes' },
    { type: 'date', key: 'due', title: 'Due' },
    { type: 'pageInterval', key: 'period', title: 'Trip dates' },
  ];
  function Columns() {
    const [query, setQuery] = useState(initial);
    return (
      <>
        <table>
          <thead>
            <tr>
              <CollectionColumnHeader query={query} onChange={setQuery} />
              {fields.map((field) => (
                <CollectionColumnHeader
                  key={field.key}
                  field={field}
                  query={query}
                  onChange={setQuery}
                />
              ))}
            </tr>
          </thead>
        </table>
        <output aria-label="Query">{JSON.stringify(query)}</output>
      </>
    );
  }
  render(<Columns />);
  const user = userEvent.setup();
  return {
    user,
    query: () => JSON.parse(screen.getByLabelText('Query').textContent!),
    click: async (name: string) => user.click(await screen.findByRole('button', { name })),
    search: async ({ name, value }: { name: string; value: string }) => {
      await user.click(screen.getByRole('button', { name: `Search ${name}` }));
      await user.type(
        await screen.findByRole('searchbox', { name: `Search ${name}` }),
        `${value}{Enter}`,
      );
    },
  };
}

test('column search and filters can be combined and cleared independently', async () => {
  const { user, query, click, search } = renderColumns();
  expect(screen.queryByRole('searchbox')).toBeNull();
  await click('Filter Name');
  await click('record');
  await click('entity');
  await user.keyboard('{Escape}');
  await click('Filter Stage');
  await click('Ready');
  await user.keyboard('{Escape}');
  await search({ name: 'Stage', value: 'ead' });
  await search({ name: 'Notes', value: 'review' });
  await search({ name: 'Due', value: '2026-12' });
  await click('Sort by Due');
  expect(query()).toEqual({
    resourceTypes: ['record', 'entity'],
    filters: [
      { property: 'stage', operator: 'in', value: ['Ready'] },
      { property: 'stage', operator: 'contains', value: 'ead' },
      { property: 'notes', operator: 'contains', value: 'review' },
      { property: 'due', operator: 'contains', value: '2026-12' },
    ],
    sort: { property: 'due', direction: 'asc' },
  });
  await click('Filter Stage');
  await click('Clear');
  await user.keyboard('{Escape}');
  expect(screen.getByRole('button', { name: 'Search Stage', pressed: true })).toBeTruthy();
  await click('Search Notes');
  await click('Clear search');
  await click('Filter Notes');
  await click('Is empty');
  expect(query()).toMatchObject({
    resourceTypes: ['record', 'entity'],
    filters: [
      { property: 'due', operator: 'contains', value: '2026-12' },
      { property: 'stage', operator: 'contains', value: 'ead' },
      { property: 'notes', operator: 'isEmpty' },
    ],
    sort: { property: 'due', direction: 'asc' },
  });
});

test('a named page interval filters by overlap and sorts by the collection key', async () => {
  const { query, click, user } = renderColumns();
  await click('Sort by Trip dates');
  await click('Filter Trip dates');
  await click('Overlaps date range: Choose dates');
  await user.click(await screen.findByText('14'));
  await user.click(screen.getByText('16'));
  await click('Apply range');
  expect(query()).toEqual({
    filters: [
      {
        property: 'period',
        operator: 'overlaps',
        value: expect.stringMatching(/^\d{4}-\d{2}-14\/\d{4}-\d{2}-16$/),
      },
    ],
    sort: { property: 'period', direction: 'asc' },
  });
  expect(screen.getByRole('button', { name: /^Overlaps date range: 14\/.+ – 16\// })).toBeTruthy();
  await click('Is empty');
  expect(query().filters).toEqual([{ property: 'period', operator: 'isEmpty' }]);
});

test('an interval from the URL shows inclusive calendar bounds without changing the expression', async () => {
  const filters = [
    { property: 'period', operator: 'overlaps' as const, value: '2024-02?/2024-03~' },
  ];
  const { query, click } = renderColumns({ filters });
  await click('Filter Trip dates');
  expect(
    screen.getByRole('button', { name: 'Overlaps date range: 01/02/2024 – 31/03/2024' }),
  ).toBeTruthy();
  expect(query().filters).toEqual(filters);
});

test('each sort button cycles through ascending, descending and unsorted', async () => {
  const { query, click } = renderColumns();
  await click('Sort by Stage');
  await click('Sort by Name');
  expect(query().sort).toEqual({ property: null, direction: 'asc' });
  await click('Sort by Name');
  expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')).toBe(
    'descending',
  );
  await click('Sort by Name');
  expect(query().sort).toBeUndefined();
});
