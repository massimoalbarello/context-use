import { afterEach, expect, test } from 'bun:test';
import type { Collection, CollectionQuery } from '@context-use/context-use/client';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { CollectionControls } from '../../src/components/collections/collection-controls';

afterEach(cleanup);

test('combines resource type, category and text filters and clears them without losing title search', async () => {
  const collection: Collection = {
    readableId: 'projects',
    title: 'Projects',
    properties: [
      { type: 'category', key: 'stage', title: 'Stage', options: ['Ready', 'Done'] },
      { type: 'text', key: 'notes', title: 'Notes' },
    ],
  };
  function Filters() {
    const [query, setQuery] = useState<CollectionQuery>({ search: 'Launch' });
    return (
      <>
        <CollectionControls collection={collection} query={query} onChange={setQuery} />
        <output aria-label="Query">{JSON.stringify(query)}</output>
      </>
    );
  }
  render(<Filters />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Filter collection' }));
  await user.click(await screen.findByRole('button', { name: 'record' }));
  await user.click(screen.getByRole('button', { name: 'entity' }));
  await user.click(screen.getByRole('button', { name: 'Ready' }));
  await user.type(screen.getByRole('searchbox', { name: 'Notes contains' }), 'review{Enter}');
  const result = screen.getByLabelText('Query');
  expect(JSON.parse(result.textContent!)).toEqual({
    search: 'Launch',
    resourceTypes: ['record', 'entity'],
    filters: [
      { property: 'stage', operator: 'in', value: ['Ready'] },
      { property: 'notes', operator: 'contains', value: 'review' },
    ],
  });
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(JSON.parse(result.textContent!)).toEqual({ search: 'Launch' });
});
