import { afterEach, expect, spyOn, test } from 'bun:test';
import type { App } from '@modelcontextprotocol/ext-apps';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialNotice, launchResource, McpAppClient, type Page } from '../../src/mcp-app/client';
import { resourceQueryKey } from '../../src/mcp-app/queries';
import { ResourceViewer } from '../../src/mcp-app/resource-viewer';
import { mockViewport } from '../support/viewport';

const page: Page = {
  collections: null,
  collectionDefinitions: [],
  address: 'context-use://page/notes',
  readableId: 'notes',
  title: 'Notes',
  excerpt: 'Things to remember.',
  publication: { isPublic: false, publishedRevisionNumber: null },
  temporalCoverage: null,
  revisionNumber: 1,
  createdAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-20T00:00:00.000Z',
  markdown: '# Notes\n\nThings to remember.',
  mentions: [],
  references: [],
  recordReferences: [],
  backlinks: [],
  revisions: [],
};

afterEach(cleanup);
function setup({
  initial = null,
  address = initial?.address ?? page.address,
  call,
  observeSize = () => () => {},
}: {
  initial?: Page | null;
  address?: string;
  call: App['callServerTool'];
  observeSize?: App['setupSizeChangedNotifications'];
}) {
  const client = new McpAppClient({
    callServerTool: call,
    setupSizeChangedNotifications: observeSize,
    openLink: () => Promise.resolve({}),
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  if (initial) {
    queryClient.setQueryData(resourceQueryKey(initial.address), { kind: 'page', value: initial });
  }
  render(
    <QueryClientProvider client={queryClient}>
      <ResourceViewer client={client} initialAddress={address} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const success = (structuredContent: Record<string, unknown>) => ({
  content: [] as [],
  structuredContent,
});
const failure = ({ code, message }: { code: string; message: string }) => ({
  ...success({ error: { code, message } }),
  isError: true,
});

test('opens an explicitly presented address or saved page and ignores discovery data', () => {
  expect(launchResource({ result: success(page) }).address).toBeUndefined();
  expect(
    launchResource({ result: { content: [], _meta: { address: page.address } } }).address,
  ).toBe(page.address);
  expect(launchResource({ result: { content: [], _meta: { page } } })).toMatchObject({
    address: page.address,
    page: { kind: 'page', value: page },
  });
});

test('uses the completed show input when the host omits result metadata', () => {
  const address = `${page.address}#summary`;
  const input = { arguments: { address } };
  const result = { content: [{ type: 'text' as const, text: 'Showing resource.' }] };
  expect(launchResource({ result, input }).address).toBe(address);
  expect(
    launchResource({ result: { ...result, _meta: { address: page.address } }, input }).address,
  ).toBe(page.address);
  expect(launchResource({ result: { ...result, isError: true }, input }).address).toBeUndefined();
  const invalid = launchResource({
    result,
    input: { arguments: { address: 'https://example.com' } },
  });
  expect(invalid.address).toBeUndefined();
  expect(invalid.notice).toContain('Could not open this resource');
});

test('renders a private CSV using the download capability returned by read_asset', async () => {
  const address = 'context-use://asset/schedule';
  const url = 'https://instance.example/mcp/asset-transfers/downloads/schedule';
  const requiredHeaders = { 'x-context-use-transfer-capability': 'single-use-test-value' };
  const fetch = spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('Name,Time\nReview,Noon'),
  );
  try {
    setup({
      address,
      call: ({ name, arguments: args }) => {
        expect(name).toBe('read_asset');
        expect(args?.address).toBe(address);
        if (args?.includeDownload) {
          return Promise.resolve(
            success({
              download: {
                method: 'GET',
                url,
                requiredHeaders,
                expiresAt: page.updatedAt,
                instructions: '',
              },
            }),
          );
        }
        return Promise.resolve(
          success({
            address,
            readableId: 'schedule',
            name: 'Schedule',
            mediaType: 'text/csv',
            extension: 'csv',
            sizeBytes: 21,
            sourceCreatedAt: null,
            publication: { isPublic: false },
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
            usages: [],
            depicts: [],
            collections: null,
            collectionDefinitions: [],
          }),
        );
      },
    });
    await screen.findByRole('cell', { name: 'Noon' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(url, {
      headers: requiredHeaders,
      credentials: 'omit',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  } finally {
    fetch.mockRestore();
  }
});

test('visible audio and video embeds request a download only for the selected clip', async () => {
  const viewport = mockViewport();
  const address = (kind: string) => `context-use://asset/${kind}-clip`;
  const clips = ['audio', 'video'];
  const embeddedPage = {
    ...page,
    markdown: ['# Notes', ...clips.map((kind) => `![${kind} clip](${address(kind)})`)].join('\n\n'),
  };
  const downloads: unknown[] = [];
  try {
    const user = setup({
      call: ({ name, arguments: args }) => {
        if (name === 'read_knowledge_page') {
          return Promise.resolve(success(embeddedPage));
        }
        expect(name).toBe('read_asset');
        if (args?.includeDownload) {
          downloads.push(args.address);
          return Promise.resolve(failure({ code: 'unavailable', message: 'Clip unavailable' }));
        }
        const kind = args?.address === address('audio') ? 'audio' : 'video';
        return Promise.resolve(
          success({
            address: address(kind),
            readableId: `${kind}-clip`,
            name: `${kind} clip`,
            mediaType: kind === 'audio' ? 'audio/wav' : 'video/webm',
            extension: null,
            sizeBytes: 256,
            sourceCreatedAt: null,
            publication: { isPublic: false },
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
            usages: [],
            depicts: [],
            collections: null,
            collectionDefinitions: [],
          }),
        );
      },
    });
    for (const kind of clips) {
      await screen.findByRole('button', { name: `Load ${kind} · ${kind} clip` });
    }
    expect(downloads).toEqual([]);
    for (const kind of clips) {
      await user.click(screen.getByRole('button', { name: `Load ${kind} · ${kind} clip` }));
      expect(downloads.at(-1)).toBe(address(kind));
    }
    expect(downloads).toEqual(clips.map(address));
  } finally {
    viewport.restore();
  }
});

test('shows an outcome when a page write returns without a preview address', () => {
  expect(initialNotice(success({ archived: true }))).toContain('Page archived');
  expect(initialNotice(success({ code: 'hypermedia_curation_guide_required' }))).toContain(
    'curation guide changed',
  );
});

test('holds the iframe height until the selected page loads', async () => {
  const request = Promise.withResolvers<Awaited<ReturnType<App['callServerTool']>>>();
  let sizing = false;
  setup({
    call: () => request.promise,
    observeSize: () => {
      sizing = true;
      return () => {
        sizing = false;
      };
    },
  });
  await screen.findByText('Loading preview');
  expect(sizing).toBe(false);
  request.resolve(success(page));
  await screen.findByRole('heading', { name: 'Notes' });
  expect(sizing).toBe(true);
});

test('validates and saves through the host when native form submission is unavailable', async () => {
  const markdownWithSetextTitle = 'Notes\n=====\n\nThings to remember.';
  let saved = page;
  const user = setup({
    call: ({ name, arguments: args }) => {
      switch (name) {
        case 'read_hypermedia_curation_guide':
          return Promise.resolve(success({ guide_version: 'current-guide' }));
        case 'save_knowledge_page_draft':
          expect(args).toMatchObject({
            address: page.address,
            expectedRevisionNumber: 1,
            guide_version: 'current-guide',
            markdown: markdownWithSetextTitle,
            temporalCoverage: '2026',
            changeMessage: 'First draft',
          });
          saved = { ...page, markdown: markdownWithSetextTitle, revisionNumber: 2 };
          return Promise.resolve({
            ...success({ address: page.address, revisionNumber: 1 }),
            _meta: { page: saved },
          });
        case 'read_knowledge_page':
          return Promise.resolve(success(saved));
        default:
          throw new Error(`Unexpected ${name}`);
      }
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Edit page' }));
  const markdown = await screen.findByRole('textbox', { name: 'Page content (Markdown)' });
  // A host iframe can allow scripts while blocking native form submission.
  (markdown as HTMLTextAreaElement).form!.addEventListener('submit', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  await user.clear(markdown);
  await user.click(screen.getByRole('button', { name: 'Save page' }));
  await screen.findByText(/must start with one H1 title/);
  await user.type(markdown, markdownWithSetextTitle);
  await user.type(screen.getByRole('textbox', { name: 'Interval (optional)' }), '2026');
  await user.type(
    screen.getByRole('textbox', { name: 'Change summary (optional)' }),
    'First draft',
  );
  await user.click(screen.getByRole('button', { name: 'Preview' }));
  expect(screen.getByRole('heading', { name: 'Notes' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Save page' }));
  await screen.findByText('Revision 2 · Private');
  expect(screen.getByRole('heading', { name: 'Notes' })).toBeTruthy();
});

test('keeps the draft after a concurrent revision conflict and never retries the write', async () => {
  let writes = 0;
  const user = setup({
    initial: page,
    call: ({ name, arguments: args }) => {
      if (name === 'read_knowledge_page') {
        return Promise.resolve(
          success(
            writes
              ? { ...page, revisionNumber: 2, markdown: '# Notes\n\nChanged elsewhere.' }
              : page,
          ),
        );
      }
      if (name === 'read_hypermedia_curation_guide') {
        return Promise.resolve(success({ guide_version: 'current-guide' }));
      }
      expect(name).toBe('save_knowledge_page_draft');
      expect(args).toMatchObject({ address: page.address, expectedRevisionNumber: 1 });
      writes++;
      return Promise.resolve(
        failure({ code: 'revision_conflict', message: 'The page changed since it was read.' }),
      );
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Edit page' }));
  const markdown = screen.getByRole('textbox', {
    name: 'Page content (Markdown)',
  }) as HTMLTextAreaElement;
  await user.type(markdown, '\n\nMy unsaved thought.');
  await user.click(screen.getByRole('button', { name: 'Save page' }));
  await screen.findByRole('alert');
  expect(markdown.value).toContain('My unsaved thought.');
  expect(writes).toBe(1);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  await screen.findByText('Changed elsewhere.');
});

test('requires confirmation to edit a public page', async () => {
  const publicPage = { ...page, publication: { isPublic: true, publishedRevisionNumber: 1 } };
  const user = setup({
    initial: publicPage,
    call: ({ name }) => {
      expect(name).toBe('read_knowledge_page');
      return Promise.resolve(success(publicPage));
    },
  });
  await user.click(await screen.findByRole('button', { name: 'Edit page' }));
  expect((screen.getByRole('button', { name: 'Save page' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  await user.click(screen.getByRole('checkbox', { name: /This page is public/ }));
  expect((screen.getByRole('button', { name: 'Save page' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
  expect(screen.queryByRole('searchbox')).toBeNull();
  expect(screen.queryByRole('list')).toBeNull();
});

test('renders untrusted Markdown without running HTML or fetching remote images', async () => {
  const { PageMarkdown } = await import('../../src/mcp-app/page-detail');
  const opened: string[] = [];
  const user = userEvent.setup();
  render(
    <PageMarkdown
      markdown={
        '# Safe content\n\n<script>alert(1)</script>\n\n[Unsafe](javascript:alert(1))\n\n![Remote photo](https://tracking.example/pixel)\n\n[External](https://example.com)\n\n## A **formatted** heading'
      }
      onExternal={(url) => opened.push(url)}
    />,
  );
  expect(document.querySelector('script')).toBeNull();
  expect(document.querySelector('img')).toBeNull();
  expect(screen.queryByRole('link', { name: 'Unsafe' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'A formatted heading' }).id).toBe(
    'a-formatted-heading',
  );
  await user.click(screen.getByRole('link', { name: 'External' }));
  expect(opened).toEqual(['https://example.com']);
});

test('moving a property saves only the order, keeps cells and sort aligned and rolls back a failed move', async () => {
  const address = 'context-use://collection/projects';
  const fields = [
    { key: 'stage', title: 'Stage', type: 'text' },
    { key: 'notes', title: 'Notes', type: 'text' },
  ];
  const definition = {
    address,
    readableId: 'projects',
    title: 'Projects',
    description: null,
    properties: fields,
  };
  const member = {
    address: page.address,
    readableId: page.readableId,
    resourceType: 'page',
    title: 'Project plan',
    properties: { stage: 'Ready', notes: 'Review' },
  };
  const pending = Promise.withResolvers<ReturnType<typeof failure>>();
  const writes: unknown[] = [];
  const user = setup({
    address,
    call: ({ name, arguments: args }) => {
      switch (name) {
        case 'read_collection':
          return Promise.resolve(success(definition));
        case 'query_collection':
          return Promise.resolve(success({ items: [member], total: 1, nextCursor: null }));
        case 'update_collection':
          writes.push(args);
          if (writes.length === 1) {
            return pending.promise;
          }
          definition.properties = [...fields].reverse();
          return Promise.resolve(success(definition));
        default:
          throw new Error(name);
      }
    },
  });
  const headers = () => screen.getAllByRole('columnheader').map((header) => header.textContent);
  const values = () =>
    within(screen.getByRole('row', { name: /Project plan/ }))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
  await user.click(await screen.findByRole('button', { name: 'Sort by Stage' }));
  await screen.findByText('Ready');
  expect(screen.queryByRole('button', { name: 'Reorder Name' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Reorder Stage' }));
  await user.click(await screen.findByRole('button', { name: 'Move right' }));
  await waitFor(() => expect(headers()).toEqual(['Name', 'Notes', 'Stage']));
  expect(values()).toEqual(['Project plan', 'Review', 'Ready']);
  pending.resolve(failure({ code: 'unavailable', message: 'Please try again.' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Please try again.');
  expect(headers()).toEqual(['Name', 'Stage', 'Notes']);
  expect(values()).toEqual(['Project plan', 'Ready', 'Review']);
  screen.getByRole('button', { name: 'Reorder Notes' }).focus();
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('button', { name: 'Move left' }));
  await waitFor(() => expect(headers()).toEqual(['Name', 'Notes', 'Stage']));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('columnheader', { name: 'Stage' }).getAttribute('aria-sort')).toBe(
    'ascending',
  );
  expect(writes).toHaveLength(2);
  for (const write of writes) {
    expect(write).toEqual({
      address,
      propertyOrder: ['notes', 'stage'],
      changeMessage: expect.any(String),
    });
  }
});

test('scrolling a collection appends mixed members and preserves the sort across previews', async () => {
  const address = 'context-use://collection/projects';
  const definition = {
    address,
    readableId: 'projects',
    title: 'Projects',
    description: 'Client engagements',
    properties: [
      { key: 'stage', title: 'Stage', type: 'category', options: ['Ready'] },
      { key: 'due', title: 'Deadline', type: 'date' },
      { key: 'period', title: 'Work period', type: 'pageInterval' },
    ],
  };
  const properties = { due: '2026-11-30', stage: 'Ready' };
  const temporalCoverage = '2025~/..';
  const memberships = {
    collections: { projects: properties },
    collectionDefinitions: [definition],
  };
  const company = {
    address: 'context-use://entity/studio',
    imageAddress: 'context-use://asset/studio-logo',
    readableId: 'studio',
    title: 'Studio',
    resourceType: 'entity',
    properties,
  };
  const record = {
    address: 'context-use://record/notes',
    readableId: 'notes',
    title: 'Meeting',
    resourceType: 'record',
    properties,
  };
  const queries: unknown[] = [];
  let failNextPage = true;
  const logo =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP438AAAAQBAYDFKhhdAAAAAElFTkSuQmCC';
  const user = setup({
    address,
    call: ({ name, arguments: args }) => {
      switch (name) {
        case 'read_collection':
          return Promise.resolve(success(definition));
        case 'read_asset':
          expect(args).toMatchObject({ address: company.imageAddress, includePreview: true });
          return Promise.resolve({
            content: [{ type: 'image', data: logo, mimeType: 'image/png' }],
            structuredContent: {
              address: company.imageAddress,
              readableId: 'studio-logo',
              name: 'Studio logo',
              mediaType: 'image/png',
              extension: 'png',
              sizeBytes: 69,
              sourceCreatedAt: null,
              publication: { isPublic: false },
              createdAt: page.createdAt,
              updatedAt: page.updatedAt,
              usages: [],
              depicts: [],
              collections: null,
              collectionDefinitions: [],
            },
          });
        case 'query_collection': {
          queries.push(args);
          if (args?.cursor && failNextPage) {
            failNextPage = false;
            return Promise.resolve(failure({ code: 'unavailable', message: 'Please retry.' }));
          }
          const items = args?.cursor
            ? [record, company]
            : [
                {
                  resourceType: 'page',
                  readableId: 'notes',
                  title: page.title,
                  address: page.address,
                  properties: { ...properties, period: temporalCoverage },
                },
              ];
          return Promise.resolve(
            success({ items, total: 3, nextCursor: args?.cursor ? null : 'more' }),
          );
        }
        case 'read_entity':
          expect(args?.address).toBe(company.address);
          return Promise.resolve(
            success({
              ...memberships,
              address: company.address,
              readableId: company.readableId,
              name: company.title,
              entityType: 'organization',
              isSelf: false,
              description: 'Design customer',
              publication: { isPublic: false },
              createdAt: page.createdAt,
              updatedAt: page.updatedAt,
            }),
          );
        case 'list_knowledge_pages':
          return Promise.resolve(success({ items: [], total: 0, nextCursor: null }));
        case 'read_record':
          return Promise.resolve(
            success({
              ...record,
              ...memberships,
              publication: { isPublic: false },
              source: { provider: 'calendar', kind: 'meeting', id: 'event' },
              body: '**Agenda**\n\n![Remote](https://example.net/image.png)',
              backlinks: [],
            }),
          );
        case 'read_knowledge_page':
          return Promise.resolve(
            success({ ...page, temporalCoverage, markdown: `\n${page.markdown}`, ...memberships }),
          );
        default:
          throw new Error(name);
      }
    },
  });
  await screen.findByRole('button', { name: 'Notes' });
  expect(screen.getByText('Client engagements')).toBeTruthy();
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    'Name',
    'Stage',
    'Deadline',
    'Work period',
  ]);
  expect(screen.getByRole('cell', { name: 'Since 2025~ · ongoing' })).toBeTruthy();
  const viewport = mockViewport();
  viewport.automatic = false;
  try {
    await user.click(screen.getByRole('button', { name: 'Sort by Deadline' }));
    await waitFor(() => expect(viewport.enter.size).toBe(1));
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Meeting' })).toBeNull();
    const [scrollToEnd] = viewport.enter.values();
    act(() => scrollToEnd!());
    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByRole('button', { name: 'Notes' })).toBeTruthy();
    expect(viewport.enter.size).toBe(0);
    await user.click(retry);
    expect((await screen.findByAltText('')).getAttribute('src')).toBe(
      `data:image/png;base64,${logo}`,
    );
    expect(screen.getAllByRole('cell', { name: '—' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Notes' })).toBeTruthy();
    expect(viewport.enter.size).toBe(0);
  } finally {
    viewport.restore();
  }
  await user.click(await screen.findByRole('button', { name: 'Meeting' }));
  expect(queries.at(-1)).toMatchObject({
    address,
    sort: { property: 'due', direction: 'asc' },
    cursor: 'more',
  });
  await screen.findByText('Agenda');
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText('Ready')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(await screen.findByRole('button', { name: 'Studio' }));
  await screen.findByRole('heading', { name: 'Studio' });
  expect(screen.getByText('Ready')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Projects' }));
  await user.click(await screen.findByRole('button', { name: 'Notes' }));
  await screen.findByRole('heading', { name: 'Notes' });
  expect(screen.getAllByRole('term').map((field) => field.textContent)).toEqual([
    'Stage',
    'Deadline',
    'Work period',
  ]);
  expect(
    within(screen.getByRole('region', { name: 'Projects' })).getByText('Since 2025~ · ongoing'),
  ).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Projects' }));
  expect(
    (await screen.findByRole('columnheader', { name: 'Deadline' })).getAttribute('aria-sort'),
  ).toBe('ascending');
});
