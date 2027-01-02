import { afterEach, expect, spyOn, test } from 'bun:test';
import type { AgentEvent, AgentState } from '@repo/agent/protocol';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Session } from '../../src/lib/auth';
import type { Asset } from '../../src/queries/assets';
import { clientsQuery } from '../../src/queries/connected-clients';
import type { EntityDetail } from '../../src/queries/entities';
import type { McpClientList } from '../../src/queries/mcp-clients';
import type { KnowledgePage } from '../../src/queries/pages';
import { type KnowledgeProfile, profileQueryOptions } from '../../src/queries/profile';
import type { ContextRecord } from '../../src/queries/records';
import { sessionQueryOptions } from '../../src/queries/session';
import { routeTree } from '../../src/routeTree.gen';
import { mockViewport } from '../support/viewport';

afterEach(cleanup);

function collectionResponse({ url, item }: { url: URL; item: unknown }) {
  const archived = !!(item && typeof item === 'object' && 'archivedAt' in item && item.archivedAt);
  const items =
    url.searchParams.get('visibility') === 'public' ||
    (url.searchParams.get('status') === 'archived') !== archived
      ? []
      : [item];
  return { items, total: items.length, nextOffset: null };
}

async function renderResourceBrowser({
  path = '/app/pages',
  agent,
  unpublishedPage = false,
  assetSourceCreatedAt = null,
  entityPagesResponse,
  archivedResource,
  publicationResponse = (url) =>
    Response.json({
      resourceType: url.pathname.split('/')[3],
      publicId: null,
      publishedAt: null,
      publishedRevisionNumber: null,
    }),
}: {
  path?: string;
  agent?: (options?: RequestInit & { before?: string | null }) => Response;
  archivedResource?: 'entity' | 'page' | 'asset';
  unpublishedPage?: boolean;
  assetSourceCreatedAt?: Asset['sourceCreatedAt'];
  publicationResponse?: (url: URL) => Response | Promise<Response>;
  entityPagesResponse?: (input: { url: URL; page: KnowledgePage }) => Response;
} = {}) {
  const timestamp = new Date('2026-01-01T00:00:00Z');
  const collection: KnowledgePage['collectionDefinitions'][number] = {
    readableId: 'projects',
    title: 'Projects',
    description: 'Upcoming launches',
    properties: [
      { key: 'status', title: 'Status', type: 'category', options: ['Ready'] },
      { key: 'deadline', title: 'Due', type: 'date' },
    ],
  };
  const properties = { deadline: '2026-12-01', status: 'Ready' };
  const memberships = path.startsWith('/app/collections')
    ? { collections: { projects: properties }, collectionDefinitions: [collection] }
    : { collections: null, collectionDefinitions: [] };
  const entity: EntityDetail = {
    ...memberships,
    archivedAt: null,
    publishedAt: null,
    readableId: 'owner',
    name: 'Owner',
    description: 'Workspace owner',
    entityType: null,
    isSelf: true,
    image: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const asset: Asset = {
    archivedAt: null,
    publishedAt: null,
    readableId: 'chart',
    name: 'Launch chart',
    mediaType: 'image/png',
    extension: 'png',
    sizeBytes: 1024,
    sourceCreatedAt: assetSourceCreatedAt,
    createdAt: timestamp,
    updatedAt: timestamp,
    usages: [],
    depicts: [],
    ...memberships,
  };
  const record: ContextRecord = {
    ...memberships,
    publishedAt: null,
    readableId: 'research',
    title: 'Research notes',
    sourceCreatedAt: null,
    sourceUpdatedAt: null,
    sourceOccurredAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    body: 'Research source content.',
    backlinks: [],
    source: { provider: 'notion', kind: 'note', id: 'source-record', url: null },
  };
  const page: KnowledgePage = {
    ...memberships,
    archivedAt: null,
    publishedAt: unpublishedPage ? timestamp.toISOString() : null,
    publishedRevisionNumber: unpublishedPage ? 1 : null,
    readableId: 'launch',
    title: 'Launch plan',
    excerpt: 'Launch overview',
    temporalCoverage: null,
    revisionNumber: unpublishedPage ? 2 : 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    markdown:
      '# Launch plan\n\n[Owner](context-use://entity/owner) uses [chart](context-use://asset/chart) and [research](context-use://record/research). See the [timeline](context-use://page/launch#timeline).\n\n## Timeline\n\n[Milestones](context-use://page/milestones#delivery)\n\n![Chart](context-use://asset/chart)',
    mentions: [entity],
    recordReferences: [
      {
        readableId: record.readableId,
        title: record.title,
        provider: record.source.provider,
        kind: record.source.kind,
        available: true,
      },
    ],
    references: [],
    backlinks: [],
    assetUsages: [],
    revisions: [],
  };
  const archived = { entity, asset, page };
  if (archivedResource) {
    archived[archivedResource].archivedAt = timestamp;
  }
  const mentionedPages = [
    {
      archivedAt: null,
      publishedAt: null,
      publishedRevisionNumber: null,
      readableId: page.readableId,
      title: page.title,
      excerpt: page.excerpt,
      temporalCoverage: page.temporalCoverage,
      revisionNumber: page.revisionNumber,
      createdAt: page.createdAt,
      updatedAt: page.updatedAt,
    },
  ];
  asset.usages = [{ kind: 'page', page: mentionedPages[0]!, presentation: 'embed' }];
  const session: Session = {
    session: {
      id: 'session',
      token: 'test',
      userId: 'owner',
      expiresAt: new Date('2099-01-01'),
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    user: {
      id: 'owner',
      name: 'Owner',
      email: 'owner@example.com',
      emailVerified: true,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(sessionQueryOptions.queryKey, session);
  client.setQueryData(clientsQuery.queryKey, [
    { id: session.session.id, createdAt: timestamp, current: true, name: null, userAgent: null },
  ]);
  const profile: KnowledgeProfile = { selfEntity: entity };
  client.setQueryData(profileQueryOptions.queryKey, profile);
  const requests: URL[] = [];
  const collectionUpdates: unknown[] = [];
  let failedResource = false;
  let pendingMilestones: Promise<void> | undefined;
  function searchResponse(url: URL) {
    const match =
      url.searchParams.get('resourceTypes') === 'collection' &&
      url.searchParams.get('query') === 'launches';
    const results = match
      ? [
          {
            resourceType: 'collection',
            collection,
            address: 'context-use://collection/projects',
            matchExcerpt: null,
          },
        ]
      : [];
    return { results, totalMatches: results.length, truncated: false };
  }
  function resourceResponse(url: URL) {
    if (url.pathname.startsWith('/api/publications/')) {
      return Promise.resolve(publicationResponse(url));
    }
    if (url.pathname === '/api/pages' && url.searchParams.has('entityReadableId')) {
      return Promise.resolve(
        entityPagesResponse?.({ url, page }) ??
          Response.json(collectionResponse({ url, item: page })),
      );
    }
    if (
      url.pathname === '/api/pages/milestones' ||
      url.pathname === '/api/pages/milestones/preview'
    ) {
      return (pendingMilestones ?? Promise.resolve()).then(() =>
        Response.json({
          ...page,
          readableId: 'milestones',
          title: 'Milestones',
          markdown: '# Milestones\n\n## Delivery\n\nLaunch delivery details.',
        }),
      );
    }
    if (url.pathname === '/api/records/research' && failedResource) {
      return Promise.resolve(
        Response.json({ error: 'Record temporarily unavailable' }, { status: 503 }),
      );
    }
    const responses: Record<string, unknown> = {
      '/api/mcp/clients': {
        items: [],
        serverUrl: 'https://example.com/mcp',
      } satisfies McpClientList,
      '/api/hypermedia/search': searchResponse(url),
      '/api/collections': {
        items: [{ ...collection, memberCount: 5 }],
        total: 1,
        nextOffset: null,
      },
      '/api/collections/projects': collection,
      '/api/collections/projects/query': {
        items: [
          { resourceType: 'entity', readableId: entity.readableId, title: entity.name, properties },
          {
            resourceType: 'entity',
            readableId: 'studio',
            title: 'Studio',
            image: { readableId: 'studio-logo' },
            properties,
          },
          { resourceType: 'page', readableId: page.readableId, title: page.title, properties },
          {
            resourceType: 'record',
            readableId: record.readableId,
            title: record.title,
            properties,
          },
          { resourceType: 'asset', readableId: asset.readableId, title: asset.name, properties },
        ],
        total: 5,
        nextOffset: null,
      },
      '/api/pages': collectionResponse({ url, item: page }),
      '/api/entities': collectionResponse({ url, item: entity }),
      '/api/assets': collectionResponse({ url, item: asset }),
      '/api/records': {
        items: [record],
        filterOptions: { providers: ['notion'], kinds: ['note'] },
        nextOffset: null,
      },
      '/api/pages/launch': page,
      '/api/pages/launch/preview': page,
      '/api/entities/owner': entity,
      '/api/entities/owner/preview': {
        ...memberships,
        archivedAt: entity.archivedAt,
        name: entity.name,
        description: entity.description,
        image: entity.image,
      },
      '/api/assets/chart': asset,
      '/api/assets/chart/preview': {
        ...memberships,
        archivedAt: asset.archivedAt,
        readableId: asset.readableId,
        name: asset.name,
        mediaType: asset.mediaType,
        extension: asset.extension,
        sizeBytes: asset.sizeBytes,
      },
      '/api/records/research': record,
    };
    if (responses[url.pathname]) {
      return Promise.resolve(Response.json(responses[url.pathname]));
    }
    throw new Error(`Unexpected API request ${url.pathname}`);
  }
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (...args: Parameters<typeof globalThis.fetch>) => {
        if (
          typeof args[0] === 'string' &&
          args[0].split('?')[0] === 'context-agent://desktop/api/agent'
        ) {
          const url = new URL(args[0]);
          requests.push(url);
          return (
            agent?.({ ...args[1], before: url.searchParams.get('before') }) ??
            new Response(null, { status: 403 })
          );
        }
        const request = new Request(...args);
        const url = new URL(request.url);
        requests.push(url);
        if (url.pathname === '/api/collections/projects' && request.method === 'PUT') {
          const body = await request.json();
          collectionUpdates.push(body);
          const fields = new Map(collection.properties.map((field) => [field.key, field]));
          collection.properties = body.propertyOrder.map((key: string) => fields.get(key));
          return Response.json(collection);
        }
        if (url.pathname.endsWith('/unarchive')) {
          const resource = Object.values(archived).find((resource) =>
            url.pathname.includes(`/${resource.readableId}/`),
          );
          if (resource) {
            resource.archivedAt = null;
          }
          return new Response(null, { status: 204 });
        }
        return resourceResponse(url);
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const router = createRouter({
    routeTree,
    defaultPreload: 'intent',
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
    requests,
    collectionUpdates,
    deferMilestones: () => {
      const pending = Promise.withResolvers<void>();
      pendingMilestones = pending.promise;
      return pending.resolve;
    },
    failRecord: (failed: boolean) => {
      failedResource = failed;
    },
    dispose: () => {
      cleanup();
      client.clear();
      fetch.mockRestore();
    },
  };
}

for (const path of ['/app', '/app/setup']) {
  test(`owner entry ${path} opens Pages as the default workspace`, async () => {
    const app = await renderResourceBrowser({ path });
    try {
      expect(await screen.findByRole('searchbox', { name: 'Search pages' })).toBeTruthy();
      expect(app.router.state.location.pathname).toBe('/app/pages');
      await userEvent.setup().click(screen.getByRole('button', { name: 'Open sidebar' }));
      const navigation = within(screen.getByRole('navigation', { name: 'Workspace' }));
      expect(navigation.getByRole('link', { name: 'Pages' }).getAttribute('aria-current')).toBe(
        'page',
      );
    } finally {
      app.dispose();
    }
  });
}

test('the web Agent menu offers Mac downloads without leaving the current page', async () => {
  const app = await renderResourceBrowser();
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await user.click(screen.getByRole('button', { name: 'Agent' }));
    const silicon = await screen.findByRole('link', { name: 'Download for Apple silicon' });
    const intel = screen.getByRole('link', { name: 'Download for Intel' });
    expect(silicon.getAttribute('href')).toEndWith('/desktop-latest/Context-Use-macOS-arm64.zip');
    expect(intel.getAttribute('href')).toEndWith('/desktop-latest/Context-Use-macOS-x64.zip');
    expect(app.router.state.location.pathname).toBe('/app/pages');
  } finally {
    app.dispose();
  }
});

test('direct web links to Agent show downloads without fetching private conversations', async () => {
  const app = await renderResourceBrowser({ path: '/app/agent' });
  try {
    expect(await screen.findByRole('link', { name: 'Download for Apple silicon' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continue with ChatGPT' })).toBeNull();
    expect(app.requests.some((url) => url.pathname === '/api/agent')).toBe(false);
  } finally {
    app.dispose();
  }
});

test('desktop reconnects the saved subscription without displaying the signed-out email', async () => {
  const selected: (number | undefined)[] = [];
  window.contextLinkedDesktop = true;
  const label = 'saved@example.com';
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: (options) => {
      if (options?.body instanceof FormData) {
        const command = JSON.parse(String(options.body.get('command')));
        if (command.action === 'connect') {
          selected.push(command.registration);
        }
      }
      return Response.json({
        accounts: [{ label, registration: 0 }],
        connectionId: crypto.randomUUID(),
        messages: [],
      } satisfies AgentState);
    },
  });
  try {
    const user = userEvent.setup();
    expect(
      await screen.findByRole('heading', { name: 'Connect your ChatGPT subscription' }),
    ).toBeTruthy();
    expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByText('Use another account')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Continue with ChatGPT' }));
    await user.click(await screen.findByRole('button', { name: 'Reconnect previous account' }));
    await waitFor(() => expect(selected).toEqual([0]));
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Continue with ChatGPT' }));
    await user.click(
      await screen.findByRole('button', { name: 'Sign in with a different account' }),
    );
    await waitFor(() => expect(selected).toEqual([0, undefined]));
  } finally {
    delete window.contextLinkedDesktop;
    app.dispose();
  }
});

test('desktop manages the connected subscription in Settings instead of the conversation', async () => {
  window.contextLinkedDesktop = true;
  const label = 'agent@example.com';
  const state: AgentState = {
    account: label,
    accounts: [{ label, registration: 0 }],
    connectionId: crypto.randomUUID(),
    messages: [],
  };
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: (options) => {
      if (options?.body instanceof FormData) {
        const command = JSON.parse(String(options.body.get('command')));
        if (command.action === 'disconnect' && command.connectionId === state.connectionId) {
          delete state.account;
        }
      }
      return Response.json(state);
    },
  });
  try {
    const user = userEvent.setup();
    await screen.findByRole('textbox', { name: 'Message Agent' });
    expect(screen.queryByText(/agent@example.com/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Disconnect ChatGPT' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Manage usage' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await user.click(screen.getByRole('link', { name: 'Settings' }));
    const settings = await screen.findByRole('navigation', { name: 'Settings' });
    await user.click(within(settings).getByRole('link', { name: 'Agent' }));
    expect(await screen.findByText(label)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Manage usage' }).getAttribute('href')).toBe(
      'https://chatgpt.com/settings/usage',
    );
    await user.click(screen.getByRole('button', { name: 'Disconnect ChatGPT' }));
    const connect = await screen.findByRole('link', { name: 'Connect ChatGPT' });
    expect(screen.queryByText(label)).toBeNull();
    await user.click(connect);
    expect(await screen.findByRole('button', { name: 'Continue with ChatGPT' })).toBeTruthy();
  } finally {
    delete window.contextLinkedDesktop;
    app.dispose();
  }
});

test('web settings do not expose the desktop subscription', async () => {
  const app = await renderResourceBrowser({ path: '/app/settings/appearance' });
  try {
    const settings = await screen.findByRole('navigation', { name: 'Settings' });
    expect(within(settings).queryByRole('link', { name: 'Agent' })).toBeNull();
    await Promise.resolve(act(() => app.router.navigate({ to: '/app/settings/agent' })));
    await screen.findByRole('heading', { name: 'MCP' });
    expect(app.requests.some((url) => url.pathname === '/api/agent')).toBe(false);
  } finally {
    app.dispose();
  }
});

test('loaded history stays visible as the latest page advances during a turn', async () => {
  window.contextLinkedDesktop = true;
  const messages = ['Oldest', 'Earlier', 'Recent', 'Next', 'Done'].map((...[text, index]) => ({
    role: 'user' as const,
    id: index + 1,
    text,
    addresses: [],
  }));
  const connectionId = crypto.randomUUID();
  const pageSize = 2;
  const page = (before: number): AgentState => ({
    account: 'Owner',
    accounts: [],
    connectionId,
    before,
    messages: messages.slice(before - 1, before - 1 + pageSize),
  });
  const first = 2;
  const sent = first + 1;
  const replied = sent + 1;
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: (options) => {
      if (options?.method === 'POST') {
        return Response.json({
          ...page(sent),
          status: 'Thinking…',
        });
      }
      if (new Headers(options?.headers).get('accept') === 'text/event-stream') {
        const event: AgentEvent = {
          type: 'state',
          state: page(replied),
        };
        return new Response(`data: ${JSON.stringify(event)}\n\n`, {
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      return Response.json(
        options?.before === String(first) ? { messages: messages.slice(0, 1) } : page(first),
      );
    },
  });
  try {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Show earlier messages' }));
    await screen.findByText('Oldest');
    await user.type(screen.getByRole('textbox', { name: 'Message Agent' }), 'Next{Enter}');
    await screen.findByText('Done');
    const chat = within(screen.getByRole('log'));
    for (const message of messages) {
      expect(chat.getByText(message.text)).toBeTruthy();
    }
    expect(chat.queryByRole('button', { name: 'Show earlier messages' })).toBeNull();
  } finally {
    delete window.contextLinkedDesktop;
    app.dispose();
  }
});

async function renderAgentTurn() {
  window.contextLinkedDesktop = true;
  const state: AgentState = {
    account: 'Owner',
    accounts: [],
    connectionId: crypto.randomUUID(),
    messages: [],
  };
  const active: AgentState = {
    ...state,
    status: 'Thinking…',
    messages: [
      { role: 'user', text: 'Write the plan', addresses: [], id: 1 },
      { role: 'assistant', text: '', addresses: [] },
    ],
  };
  const commands: string[] = [];
  let emit!: (event: AgentEvent) => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      emit = (event) =>
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
    },
  });
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: (options) => {
      if (new Headers(options?.headers).get('accept') === 'text/event-stream') {
        return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
      }
      if (options?.body instanceof FormData) {
        const { action } = JSON.parse(String(options.body.get('command')));
        commands.push(action);
        if (action === 'stop') {
          emit({ type: 'state', state });
          return Response.json(state);
        }
        return Response.json(active);
      }
      return Response.json(state);
    },
  });
  return {
    active,
    state,
    commands,
    emit,
    router: app.router,
    dispose() {
      delete window.contextLinkedDesktop;
      app.dispose();
    },
  };
}

test('Agent keeps the composer editable without sending a second request while busy', async () => {
  const app = await renderAgentTurn();
  try {
    const user = userEvent.setup();
    const composer = await screen.findByRole('textbox', { name: 'Message Agent' });
    await user.type(composer, 'Write the plan{Enter}');
    const chat = within(screen.getByRole('log'));
    expect((await chat.findByRole('status')).textContent).toBe('Thinking…');
    await user.type(composer, 'Next request{Enter}');
    expect(app.commands).toEqual(['send']);
    app.emit({
      type: 'progress',
      status: 'Choose a file to upload',
      upload: { id: crypto.randomUUID(), name: 'Note' },
    });
    expect(await chat.findByLabelText(/Choose a file to upload/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    await screen.findByRole('button', { name: 'Send message' });
    expect(chat.queryByLabelText(/Choose a file to upload/)).toBeNull();
    expect(screen.getByDisplayValue('Next request')).toBe(composer);
  } finally {
    app.dispose();
  }
});

test('Agent shows live calls and the latest turn’s reported reasoning usage', async () => {
  const app = await renderAgentTurn();
  try {
    const user = userEvent.setup();
    const composer = await screen.findByRole('textbox', { name: 'Message Agent' });
    await user.type(composer, 'Write the plan{Enter}');
    const chat = within(screen.getByRole('log'));
    await chat.findByRole('status');
    app.emit({ type: 'delta', text: 'I’ll check the workspace.' });
    await chat.findByText('I’ll check the workspace.');
    const first = { id: 'a', title: 'Search hypermedia' };
    app.emit({
      type: 'progress',
      status: first.title,
      activity: { tools: [first], callingTool: true, reasoningTokens: 0 },
    });
    const disclosure = await chat.findByRole('button', { name: '1 tool call' });
    expect(chat.getByRole('status').textContent).toBe(first.title);
    expect(chat.queryByText(/reasoning tokens/)).toBeNull();
    await user.click(disclosure);
    const activity = {
      tools: [first, { id: 'b', title: 'Create knowledge page' }],
      callingTool: false,
      reasoningTokens: 124,
    };
    app.emit({ type: 'progress', status: 'Thinking…', activity });
    expect(await chat.findByText('124 reasoning tokens')).toBeTruthy();
    expect(chat.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      first.title,
      'Create knowledge page',
    ]);
    app.emit({
      type: 'state',
      state: {
        ...app.state,
        activity,
        messages: [
          app.active.messages[0]!,
          { role: 'assistant', id: 2, text: 'Done', addresses: [] },
        ],
      },
    });
    await chat.findByText('Done');
    expect(chat.queryByRole('status')).toBeNull();
    expect(chat.getByRole('button', { name: '2 tool calls' })).toBeTruthy();
  } finally {
    app.dispose();
  }
});

test('Agent replaces a live resource link with the inline link as Markdown streams in', async () => {
  const app = await renderAgentTurn();
  const { state, active, emit } = app;
  const address = 'context-use://page/launch';
  try {
    const user = userEvent.setup();
    const composer = await screen.findByRole('textbox', { name: 'Message Agent' });
    await user.type(composer, 'Write the plan{Enter}');
    await screen.findByRole('button', { name: 'Stop' });
    const chat = within(screen.getByRole('log'));
    await user.type(composer, 'Another idea');
    emit({ type: 'state', state: active });
    emit({ type: 'delta', text: 'Here is' });
    expect(await chat.findByText('Here is')).toBeTruthy();
    expect(chat.queryByRole('status')).toBeNull();
    emit({ type: 'resource', address, changed: true });
    const preview = await screen.findByRole('link', { name: 'Launch' });
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(preview.getAttribute('href')).toContain('/app/pages/launch');
    await user.click(preview);
    const panel = await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    expect(app.router.state.location.pathname).toBe('/app/agent');
    const ending =
      ' **your plan**.\n\n| Page | Story |\n|---|---|\n| [Launch plan](context-use://page/launch) | Next steps |';
    emit({ type: 'delta', text: ending });
    expect(await chat.findByRole('columnheader', { name: 'Story' })).toBeTruthy();
    expect(chat.getByText('your plan').tagName).toBe('STRONG');
    expect(chat.getAllByRole('link')).toHaveLength(1);
    expect(chat.getByRole('link', { name: 'Launch plan' })).toBeTruthy();
    emit({
      type: 'state',
      state: {
        ...state,
        messages: [
          active.messages[0]!,
          { role: 'assistant', id: 2, text: `Here is${ending}`, addresses: [address] },
        ],
      },
    });
    await screen.findByRole('button', { name: 'Send message' });
    expect(screen.getByDisplayValue('Another idea')).toBe(composer);
    await user.click(within(panel).getByRole('button', { name: 'Close preview' }));
    await user.click(chat.getByRole('link', { name: 'Launch plan' }));
    const reopened = await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    expectCurrentDestination('Agent');
    await user.click(within(reopened).getByRole('button', { name: 'Expand' }));
    expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/agent');
    expectCurrentDestination('Pages');
    await user.click(screen.getByRole('link', { name: 'Owner' }));
    await screen.findByRole('heading', { name: 'Owner' });
    expectCurrentDestination('Entities');
    await user.click(screen.getByRole('button', { name: /back/i }));
    await screen.findByRole('heading', { name: 'Launch plan' });
    expectCurrentDestination('Pages');
    await user.click(screen.getByRole('button', { name: /back/i }));
    expectCurrentDestination('Agent');
    expect(await screen.findByDisplayValue('Another idea')).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Knowledge page preview' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.queryByRole('complementary', { name: 'Knowledge page preview' })).toBeNull();
    expect(screen.getByDisplayValue('Another idea')).toBeTruthy();
  } finally {
    app.dispose();
  }
});

test('Agent renders saved Markdown safely and opens collection and entity previews alongside the chat', async () => {
  window.contextLinkedDesktop = true;
  const message =
    '## Highlights\n\n- [Workspace](context-use://collection/projects)\n- [Contact](context-use://entity/owner)\n- [Reference](https://example.com/notes)\n\n![Remote](https://example.com/image.jpg) <img src="https://example.com/tracker"> [Unsafe](javascript:alert)';
  const state: AgentState = {
    account: 'Owner',
    accounts: [],
    connectionId: crypto.randomUUID(),
    messages: [
      { role: 'user', id: 1, text: '**Keep this literal**', addresses: [] },
      {
        role: 'assistant',
        id: 2,
        text: `${message}\n\n\`[Example](context-use://page/launch)\``,
        addresses: [
          'context-use://collection/projects',
          'context-use://entity/owner',
          'context-use://page/launch',
        ],
      },
    ],
  };
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: () => Response.json(state),
  });
  try {
    const user = userEvent.setup();
    const chat = within(await screen.findByRole('log'));
    expect(chat.getByText('**Keep this literal**')).toBeTruthy();
    expect(chat.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Workspace',
      'Contact',
      expect.stringContaining('Reference'),
      'Launch',
    ]);
    expect(chat.getByRole('link', { name: 'Launch' }).getAttribute('href')).toContain(
      '/app/pages/launch',
    );
    expect(chat.getByRole('heading', { name: 'Highlights' })).toBeTruthy();
    expect(chat.getByRole('list')).toBeTruthy();
    expect(chat.queryByRole('link', { name: 'Unsafe' })).toBeNull();
    expect(chat.queryByRole('img')).toBeNull();
    expect(chat.getByRole('link', { name: /Reference/ }).getAttribute('target')).toBe('_blank');
    await user.click(chat.getByRole('link', { name: 'Workspace' }));
    const panel = await screen.findByRole('complementary', { name: 'Collection preview' });
    await within(panel).findByRole('table', { name: 'Projects' });
    await user.click(chat.getByRole('link', { name: 'Contact' }));
    expect(await screen.findByRole('complementary', { name: 'Entity preview' })).toBeTruthy();
    expect(app.router.state.location.search.preview).toBeUndefined();
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
    expect(app.router.state.location.pathname).toBe('/app/agent');
    await user.click(chat.getByRole('link', { name: 'Workspace' }));
    await user.click(await screen.findByRole('button', { name: 'Expand' }));
    await waitFor(() =>
      expect(app.router.state.location.pathname).toBe('/app/collections/projects'),
    );
  } finally {
    delete window.contextLinkedDesktop;
    app.dispose();
  }
});

test('narrow Agent links open detail directly and return to the same draft', async () => {
  const viewport = mockNarrowWorkspace();
  window.contextLinkedDesktop = true;
  const state: AgentState = {
    account: 'Owner',
    accounts: [],
    connectionId: crypto.randomUUID(),
    messages: [
      {
        role: 'assistant',
        id: 1,
        text: '[See notes](context-use://record/research)',
        addresses: [],
      },
    ],
  };
  const app = await renderResourceBrowser({
    path: '/app/agent',
    agent: () => Response.json(state),
  });
  try {
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Message Agent' }), 'Keep writing');
    await user.click(screen.getByRole('link', { name: 'See notes' }));
    expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: /preview/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByDisplayValue('Keep writing')).toBeTruthy();
    expect(app.router.state.location.search.resource).toBeUndefined();
  } finally {
    delete window.contextLinkedDesktop;
    app.dispose();
    viewport.mockRestore();
  }
});

test('resource navigation opens unselected collections with their own toolbar and preview', async () => {
  const app = await renderResourceBrowser();
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    for (const { destination, query, resource, preview, creation, filters } of [
      {
        destination: 'Pages',
        query: 'Search pages',
        resource: 'Launch plan Launch overview',
        preview: 'Knowledge page preview',
        creation: 'New page',
        filters: 'Filter pages',
      },
      {
        destination: 'Entities',
        query: 'Search entities',
        resource: 'Owner You Workspace owner',
        preview: 'Entity preview',
        creation: 'New entity',
        filters: 'Filter entities',
      },
      {
        destination: 'Assets',
        query: 'Search assets',
        resource: 'Launch chart PNG · 1.0 KB',
        preview: 'Asset preview',
        creation: 'New asset',
        filters: 'Filter assets',
      },
      {
        destination: 'Records',
        query: 'Search records',
        resource: 'Research notes notion · note',
        preview: 'Record preview',
        creation: undefined,
        filters: 'Filter records',
      },
    ]) {
      await user.click(
        within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', {
          name: destination,
        }),
      );
      expect(await screen.findByRole('searchbox', { name: query })).toBeTruthy();
      expect(screen.queryByRole('complementary', { name: /preview$/ })).toBeNull();
      expect(app.router.state.location.pathname).toBe(`/app/${destination.toLowerCase()}`);
      if (creation) {
        expect(screen.getByRole('link', { name: creation })).toBeTruthy();
      } else {
        expect(screen.queryByRole('link', { name: /New / })).toBeNull();
      }
      if (filters) {
        expect(screen.getByRole('button', { name: filters })).toBeTruthy();
      } else {
        expect(screen.queryByRole('button', { name: /Filter/ })).toBeNull();
      }
      await user.click(screen.getByRole('link', { name: resource }));
      expect(await screen.findByRole('complementary', { name: preview })).toBeTruthy();
      expect(screen.getByRole('searchbox', { name: query })).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Expand' }));
      expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
      expect(screen.queryByRole('searchbox')).toBeNull();
      expect(screen.queryByRole('button', { name: /Filter/ })).toBeNull();
      expect(screen.queryByRole('link', { name: /New / })).toBeNull();
    }
  } finally {
    app.dispose();
  }
});

test('side previews preserve the collection and filters while navigating related resources', async () => {
  const app = await renderResourceBrowser({ path: '/app/pages?interval=without' });
  const user = userEvent.setup();
  try {
    const listLink = await screen.findByRole('link', { name: 'Launch plan Launch overview' });
    await user.click(listLink);
    await user.click(await screen.findByRole('link', { name: 'Owner' }));
    expect(await screen.findByRole('complementary', { name: 'Entity preview' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages');
    expect(app.router.state.location.search).toMatchObject({
      interval: 'without',
      resource: 'entity',
      resourceId: 'owner',
    });
    app.router.history.back();
    expect(
      await screen.findByRole('complementary', { name: 'Knowledge page preview' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'chart' }));
    expect(await screen.findByRole('img', { name: 'Launch chart' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages');
    app.router.history.back();
    await user.click(await screen.findByRole('link', { name: 'research' }));
    expect(await screen.findByText('Research source content.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close preview' }));
    await waitFor(() => expect(document.activeElement).toBe(listLink));
    expect(app.router.state.location.search.interval).toBe('without');
  } finally {
    app.dispose();
  }
});

function mockNarrowWorkspace() {
  return spyOn(window, 'matchMedia').mockImplementation((query) => ({
    matches: query === '(max-width: 767px)',
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
  }));
}

test('mobile workspace switches between the menu and one full-screen section', async () => {
  const matchMedia = mockNarrowWorkspace();
  const app = await renderResourceBrowser({ path: '/app' });
  try {
    const user = userEvent.setup();
    const workspace = () => screen.queryByRole('navigation', { name: 'Workspace' });
    expect(workspace()).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();

    await user.click(screen.getByRole('link', { name: 'Pages' }));
    const search = await screen.findByRole('searchbox', { name: 'Search pages' });
    expect(workspace()).toBeNull();
    await user.type(search, 'draft');
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.getByDisplayValue('draft')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await user.click(screen.getByRole('link', { name: 'Entities' }));
    expect(await screen.findByRole('searchbox', { name: 'Search entities' })).toBeTruthy();
    expect(workspace()).toBeNull();
  } finally {
    app.dispose();
    matchMedia.mockRestore();
  }
});

test('mobile settings Back retraces sections, the settings menu and the originating tab', async () => {
  const matchMedia = mockNarrowWorkspace();
  const app = await renderResourceBrowser();
  try {
    const user = userEvent.setup();
    const follow = async (name: string) => user.click(await screen.findByRole('link', { name }));
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await follow('Settings');
    for (const name of ['MCP', 'Cloud', 'Appearance']) {
      expect(await screen.findByRole('navigation', { name: 'Settings' })).toBeTruthy();
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
      await follow(name);
      expect(await screen.findByRole('heading', { name })).toBeTruthy();
      expect(screen.queryByRole('navigation', { name: 'Settings' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Back' }));
    }
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('searchbox', { name: 'Search pages' })).toBeTruthy();
  } finally {
    app.dispose();
    matchMedia.mockRestore();
  }
});

test('narrow screens open expanded detail directly and restore browsing on return', async () => {
  const matchMedia = mockNarrowWorkspace();
  const app = await renderResourceBrowser();
  try {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Launch plan Launch overview' }));
    expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: /preview$/ })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(await screen.findByRole('link', { name: 'Owner' }));
    expect(await screen.findByRole('heading', { name: 'Owner' })).toBeTruthy();
    expect(app.router.state.location.search.expanded).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    expectCurrentDestination('Entities');
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Launch plan' })).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('searchbox', { name: 'Search pages' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages');
    expect(app.router.state.location.search.resource).toBeUndefined();
  } finally {
    app.dispose();
    matchMedia.mockRestore();
  }
});

test('preview failures can be retried without leaving the collection', async () => {
  const app = await renderResourceBrowser();
  try {
    const user = userEvent.setup();
    app.failRecord(true);
    await user.click(await screen.findByRole('link', { name: 'Launch plan Launch overview' }));
    await user.click(await screen.findByRole('link', { name: 'research' }));
    expect(await screen.findByText('Record temporarily unavailable')).toBeTruthy();
    app.failRecord(false);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Research source content.')).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages');
  } finally {
    app.dispose();
  }
});

test('direct detail URLs keep related resources expanded and support browser Back', async () => {
  const app = await renderResourceBrowser({ path: '/app/pages/launch' });
  try {
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'Launch plan' })).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Owner' }));
    expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Owner' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages');
    expect(screen.queryByRole('searchbox')).toBeNull();
    app.router.history.back();
    expect(await screen.findByRole('heading', { name: 'Launch plan' })).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/app/pages/launch');
    expect(screen.queryByRole('searchbox')).toBeNull();
  } finally {
    app.dispose();
  }
});

test('Back crosses tabs and direct details, then stops at the original tab', async () => {
  const app = await renderResourceBrowser({ path: '/app/pages?interval=without' });
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await user.click(screen.getByRole('link', { name: 'Assets' }));
    await screen.findByRole('searchbox', { name: 'Search assets' });
    await user.click(screen.getByRole('link', { name: /Owner Your entity/ }));
    await screen.findByRole('heading', { name: 'Owner' });
    expectCurrentDestination('Entities');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('searchbox', { name: 'Search assets' });
    expectCurrentDestination('Assets');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('searchbox', { name: 'Search pages' });
    expect(app.router.state.location.search.interval).toBe('without');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  } finally {
    app.dispose();
  }
});

test('Back retains the last 20 steps across repeated visits to the same tabs', async () => {
  const app = await renderResourceBrowser();
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    const limit = 20;
    for (let step = 1; step <= limit + 1; step++) {
      const nav = within(screen.getByRole('navigation', { name: 'Workspace' }));
      await user.click(nav.getByRole('link', { name: step % 2 ? 'Assets' : 'Pages' }));
    }
    for (let step = limit; step > 0; step--) {
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expectCurrentDestination(step % 2 ? 'Assets' : 'Pages');
    }
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  } finally {
    app.dispose();
  }
});

test('settings Back restores the previous section and then the originating tab', async () => {
  const app = await renderResourceBrowser({ path: '/app/assets' });
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    await user.click(screen.getByRole('link', { name: 'Settings' }));
    await screen.findByRole('heading', { name: 'MCP' });
    await user.click(screen.getByRole('link', { name: 'Appearance' }));
    await screen.findByRole('heading', { name: 'Appearance' });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('heading', { name: 'MCP' });
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('searchbox', { name: 'Search assets' });
    expectCurrentDestination('Assets');
  } finally {
    app.dispose();
  }
});

for (const path of [
  '/app/pages?resource=page&resourceId=launch&expanded=true',
  '/app/pages/launch',
  '/app/collections/projects',
  '/app/settings/appearance',
]) {
  test(`opening ${path} directly has no Back destination`, async () => {
    const app = await renderResourceBrowser({ path });
    try {
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('button', { name: /back/i })).toBeNull();
      expect(screen.queryByRole('link', { name: /back/i })).toBeNull();
    } finally {
      app.dispose();
    }
  });
}

test('preview links retain canonical URLs and modifier clicks without leaving the collection', async () => {
  const viewport = mockViewport();
  const app = await renderResourceBrowser({ path: '/app/pages?resource=page&resourceId=launch' });
  const user = userEvent.setup();
  try {
    const preview = await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    for (const [name, path] of [
      ['Owner', '/app/entities/owner'],
      ['chart', '/app/assets/chart'],
      ['research', '/app/records/research'],
      ['timeline', '/app/pages/launch'],
    ] as const) {
      const link = await within(preview).findByRole('link', { name });
      expect(link.getAttribute('href')).toStartWith(path);
      await user.keyboard('{Control>}');
      await user.click(link);
      await user.keyboard('{/Control}');
      expect(app.router.state.location.pathname).toBe('/app/pages');
      expect(app.router.state.location.search.resourceId).toBe('launch');
    }
    expect(within(preview).getByRole('img', { name: 'Chart' }).getAttribute('src')).toBe(
      '/api/assets/chart/content',
    );
    await user.click(within(preview).getByRole('link', { name: 'timeline' }));
    expect(app.router.state.location.hash).toBe('timeline');
    expect(app.router.state.location.search.resourceId).toBe('launch');
  } finally {
    app.dispose();
    viewport.restore();
  }
});

for (const { kind, id, name, edit, relationships } of [
  {
    kind: 'asset',
    id: 'chart',
    name: 'Launch chart',
    edit: 'Edit asset',
    relationships: 'Embedded in',
  },
  {
    kind: 'entity',
    id: 'owner',
    name: 'Owner',
    edit: 'Edit entity',
    relationships: 'Mentioned by',
  },
]) {
  test(`${kind} previews load identity independently and Expand loads full detail`, async () => {
    const app = await renderResourceBrowser({
      path: `/app/${kind === 'asset' ? 'assets' : 'entities'}?resource=${kind}&resourceId=${id}`,
    });
    try {
      const user = userEvent.setup();
      await screen.findByRole('heading', { name });
      const preview = screen.getByRole('complementary', {
        name: `${kind === 'asset' ? 'Asset' : 'Entity'} preview`,
      });
      expect(within(preview).queryByText(relationships)).toBeNull();
      const path = `/api/${kind === 'asset' ? 'assets' : 'entities'}/${id}`;
      expect(
        app.requests
          .filter((url) => url.pathname === path || url.pathname === `${path}/preview`)
          .map((url) => url.pathname + url.search),
      ).toEqual([`${path}/preview?includeArchived=true`]);
      await user.click(screen.getByRole('button', { name: 'Expand' }));
      await screen.findByRole('button', { name: edit });
      expect(screen.getByText(relationships)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Launch plan Launch overview' })).toBeTruthy();
      expect(
        app.requests
          .filter((url) => url.pathname === path || url.pathname === `${path}/preview`)
          .map((url) => url.pathname + url.search),
      ).toEqual([`${path}/preview?includeArchived=true`, `${path}?includeArchived=true`]);
    } finally {
      app.dispose();
    }
  });
}

test('searching and clearing an asset query preserves its preview', async () => {
  const app = await renderResourceBrowser({ path: '/app/assets?resource=asset&resourceId=chart' });
  try {
    const user = userEvent.setup();
    const input = await screen.findByRole('searchbox', { name: 'Search assets' });
    await user.type(input, 'launch{Enter}');
    await waitFor(() => expect(app.router.state.location.search.q).toBe('launch'));
    expect(screen.getByRole('complementary', { name: 'Asset preview' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(app.router.state.location.search.q).toBeUndefined());
    expect(app.router.state.location.search.resourceId).toBe('chart');
  } finally {
    app.dispose();
  }
});

for (const { path, filter, reset, key } of [
  {
    path: '/app/entities?entityType=person&visibility=private&resource=page&resourceId=launch',
    filter: 'Filter entities',
    reset: 'Reset filters',
    key: 'entityType',
  },
  {
    path: '/app/records?provider=notion&resource=page&resourceId=launch',
    filter: 'Filter records',
    reset: 'Reset filters',
    key: 'provider',
  },
] as const) {
  test(`${filter} resets only collection criteria and keeps the selected preview`, async () => {
    const app = await renderResourceBrowser({ path: path });
    try {
      const user = userEvent.setup();
      await screen.findByRole('heading', { name: 'Launch plan' });
      await user.click(screen.getByRole('button', { name: filter }));
      await user.click(screen.getByRole('button', { name: reset }));
      await waitFor(() => expect(app.router.state.location.search[key]).toBeUndefined());
      if (key === 'entityType') {
        expect(app.router.state.location.search.visibility).toBeUndefined();
      }
      expect(app.router.state.location.search.resourceId).toBe('launch');
    } finally {
      app.dispose();
    }
  });
}

test('page interval and date filters keep the selected resource', async () => {
  const app = await renderResourceBrowser({
    path: '/app/pages?from=2026-01-01&to=2026-01-31&resource=page&resourceId=launch',
  });
  try {
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Launch plan' });
    await user.click(screen.getByRole('button', { name: 'Filter pages' }));
    await user.click(
      screen.getByRole('button', { name: 'Filter by date range: 01/01/2026 – 31/01/2026' }),
    );
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(app.router.state.location.search.from).toBeUndefined());
    expect(app.router.state.location.search.resourceId).toBe('launch');
    await user.click(screen.getByRole('tab', { name: 'Without' }));
    await waitFor(() => expect(app.router.state.location.search.interval).toBe('without'));
    expect(app.router.state.location.search.resourceId).toBe('launch');
  } finally {
    app.dispose();
  }
});

function expectCurrentDestination(name: string) {
  const navigation = within(screen.getByRole('navigation', { name: 'Workspace' }));
  expect(navigation.getByRole('link', { current: 'page' })).toBe(
    navigation.getByRole('link', { name }),
  );
}

for (const { link, kind, id, destination } of [
  { link: 'Owner', kind: 'entity', id: 'owner', destination: 'Entities' },
  { link: 'chart', kind: 'asset', id: 'chart', destination: 'Assets' },
  { link: 'research', kind: 'record', id: 'research', destination: 'Records' },
  { link: 'timeline', kind: 'page', id: 'launch', destination: 'Pages' },
]) {
  test(`expanded ${kind} links highlight their section and Back restores the previous detail`, async () => {
    const app = await renderResourceBrowser({
      path: '/app/entities?entityType=person&resource=page&resourceId=launch',
    });
    try {
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
      expectCurrentDestination('Entities');
      const preview = app.router.state.location.href;
      await user.click(screen.getByRole('button', { name: 'Expand' }));
      expectCurrentDestination('Pages');
      const original = app.router.state.location.href;
      await user.click(await screen.findByRole('link', { name: link }));
      expect(app.router.state.location.search).toMatchObject({
        resource: kind,
        resourceId: id,
        expanded: true,
      });
      expectCurrentDestination(destination);
      const expanded = screen.getByRole('region', { name: 'Expanded resource' });
      if (kind !== 'page') {
        expect(document.activeElement).toBe(expanded);
      }
      expect(screen.queryByRole('complementary', { name: /preview$/ })).toBeNull();
      expect(screen.queryByRole('searchbox')).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Back' }));
      await waitFor(() => expect(app.router.state.location.href).toBe(original));
      expectCurrentDestination('Pages');
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(
        await screen.findByRole('complementary', { name: 'Knowledge page preview' }),
      ).toBeTruthy();
      expect(app.router.state.location.href).toBe(preview);
      expectCurrentDestination('Entities');
      expect(await screen.findByRole('searchbox', { name: 'Search entities' })).toBeTruthy();
    } finally {
      app.dispose();
    }
  });
}

for (const expanded of [false, true]) {
  test(`section links reveal asynchronously loaded content in ${expanded ? 'expanded detail' : 'preview'}`, async () => {
    const app = await renderResourceBrowser({
      path: `/app/pages?resource=page&resourceId=launch${expanded ? '&expanded=true' : ''}`,
    });
    const revealed: HTMLElement[] = [];
    const scroll = spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (
      this: HTMLElement,
    ) {
      revealed.push(this);
    });
    try {
      const release = app.deferMilestones();
      const user = userEvent.setup();
      await user.click(await screen.findByRole('link', { name: 'Milestones' }));
      expect(app.router.state.location.hash).toBe('delivery');
      expect(screen.queryByRole('heading', { name: 'Delivery' })).toBeNull();
      release();
      const section = await screen.findByRole('heading', { name: 'Delivery' });
      await waitFor(() => expect(revealed).toContain(section));
    } finally {
      scroll.mockRestore();
      app.dispose();
    }
  });
}

for (const collection of ['pages', 'entities', 'assets'] as const) {
  test(`${collection} visibility changes preserve selection, search, and browsing history`, async () => {
    const app = await renderResourceBrowser({
      path: `/app/${collection}?visibility=private&resource=page&resourceId=launch`,
    });
    try {
      const user = userEvent.setup();
      await screen.findByRole('heading', { name: 'Launch plan' });
      expect(screen.queryByRole('tablist', { name: 'Visibility' })).toBeNull();
      await user.click(screen.getByRole('button', { name: `Filter ${collection}` }));
      const group = screen.getByRole('tablist', { name: 'Visibility' });
      expect(within(group).getByRole('tab', { name: 'Private', selected: true })).toBeTruthy();
      await user.click(within(group).getByRole('tab', { name: 'Public' }));
      await waitFor(() => expect(app.router.state.location.search.visibility).toBe('public'));
      expect(app.router.state.location.search.resourceId).toBe('launch');
      expect(await screen.findByText(`No ${collection} match these filters.`)).toBeTruthy();
      expect(
        app.requests.some(
          (url) =>
            url.pathname === `/api/${collection}` &&
            url.searchParams.get('visibility') === 'public',
        ),
      ).toBe(true);
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('tablist', { name: 'Visibility' })).toBeNull();
      await user.type(screen.getByRole('searchbox'), 'launch{Enter}');
      await waitFor(() => expect(app.router.state.location.search.q).toBe('launch'));
      expect(
        app.requests.some(
          (url) =>
            url.pathname === '/api/hypermedia/search' &&
            url.searchParams.get('visibility') === 'public',
        ),
      ).toBe(true);
      await user.click(screen.getByRole('button', { name: 'Expand' }));
      expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
      expect(screen.queryByRole('tablist', { name: 'Visibility' })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Back' }));
      await user.click(await screen.findByRole('button', { name: `Filter ${collection}` }));
      expect(await screen.findByRole('tab', { name: 'Public', selected: true })).toBeTruthy();
      await user.keyboard('{Escape}');
      expect(app.router.state.location.search).toMatchObject({
        q: 'launch',
        visibility: 'public',
        resourceId: 'launch',
      });
      app.router.history.forward();
      expect(await screen.findByRole('region', { name: 'Expanded resource' })).toBeTruthy();
      await user.click(screen.getByRole('button', { name: 'Back' }));
      await user.click(await screen.findByRole('button', { name: `Filter ${collection}` }));
      await user.click(
        within(screen.getByRole('tablist', { name: 'Visibility' })).getByRole('tab', {
          name: 'All',
        }),
      );
      await waitFor(() => expect(app.router.state.location.search.visibility).toBeUndefined());
      expect(app.router.state.location.search).toMatchObject({ q: 'launch', resourceId: 'launch' });
      expect(app.router.state.location.href).not.toContain('visibility');
      await user.keyboard('{Escape}');
      await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
      await user.click(
        within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', {
          name: 'Records',
        }),
      );
      expect(await screen.findByRole('searchbox', { name: 'Search records' })).toBeTruthy();
      expect(screen.queryByRole('tablist', { name: 'Visibility' })).toBeNull();
      expect(app.router.state.location.search.visibility).toBeUndefined();
    } finally {
      app.dispose();
    }
  });
}

test('entity preview paginates mentioning pages, retries without losing rows, and keeps collection navigation', async () => {
  let failNextPage = true;
  const app = await renderResourceBrowser({
    path: '/app/entities?resource=entity&resourceId=owner',
    entityPagesResponse: ({ url, page }) => {
      const isNextPage = url.searchParams.get('offset') === '1';
      if (isNextPage && failNextPage) {
        failNextPage = false;
        return Response.json({ error: 'Next page unavailable' }, { status: 503 });
      }
      return Response.json({
        items: [isNextPage ? { ...page, readableId: 'milestones', title: 'Milestones' } : page],
        total: 2,
        nextOffset: isNextPage ? null : 1,
      });
    },
  });
  const user = userEvent.setup();
  try {
    const preview = await screen.findByRole('complementary', { name: 'Entity preview' });
    const mentions = within(preview).getByRole('region', { name: 'Mentioned in' });
    await within(mentions).findByRole('link', { name: 'Launch plan Launch overview' });
    expect(app.requests.some((url) => url.searchParams.get('entityReadableId') === 'owner')).toBe(
      true,
    );
    await user.click(within(mentions).getByRole('button', { name: 'Load more' }));
    await within(mentions).findByText('Couldn’t load more.');
    expect(within(mentions).getAllByRole('link')).toHaveLength(1);
    await user.click(within(mentions).getByRole('button', { name: 'Retry' }));
    const nextPage = await within(mentions).findByRole('link', {
      name: 'Milestones Launch overview',
    });
    expect(within(mentions).getAllByRole('link')).toHaveLength(2);
    expect(within(mentions).queryByRole('button', { name: 'Load more' })).toBeNull();
    await user.click(nextPage);
    await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    expect(app.router.state.location.pathname).toBe('/app/entities');
    expect(app.router.state.location.search).toMatchObject({
      resource: 'page',
      resourceId: 'milestones',
    });
  } finally {
    app.dispose();
  }
});

test('entity preview keeps its identity visible when mentioning pages fail and can recover', async () => {
  let unavailable = true;
  const app = await renderResourceBrowser({
    path: '/app/entities?resource=entity&resourceId=owner',
    entityPagesResponse: ({ url, page }) =>
      unavailable
        ? Response.json({ error: 'Pages temporarily unavailable' }, { status: 503 })
        : Response.json(collectionResponse({ url, item: page })),
  });
  const user = userEvent.setup();
  try {
    const preview = await screen.findByRole('complementary', { name: 'Entity preview' });
    await within(preview).findByText('Pages temporarily unavailable');
    expect(within(preview).getByRole('heading', { name: 'Owner' })).toBeTruthy();
    unavailable = false;
    await user.click(within(preview).getByRole('button', { name: 'Try again' }));
    await within(preview).findByRole('link', { name: 'Launch plan Launch overview' });
  } finally {
    app.dispose();
  }
});

test('entity preview explains when no pages mention it', async () => {
  const app = await renderResourceBrowser({
    path: '/app/entities?resource=entity&resourceId=owner',
    entityPagesResponse: () => Response.json({ items: [], total: 0, nextOffset: null }),
  });
  try {
    const preview = await screen.findByRole('complementary', { name: 'Entity preview' });
    await within(preview).findByText('No pages mention this entity yet.');
    expect(within(preview).queryByRole('button', { name: 'Load more' })).toBeNull();
  } finally {
    app.dispose();
  }
});

for (const [kind, id, label] of [
  ['page', 'launch', 'Knowledge page'],
  ['entity', 'owner', 'Entity'],
  ['asset', 'chart', 'Asset'],
  ['record', 'research', 'Record'],
] as const) {
  for (const published of [false, true]) {
    test(`${kind} preview shows its ${published ? 'Public' : 'Private'} status`, async () => {
      const app = await renderResourceBrowser({
        path: `/app/pages?resource=${kind}&resourceId=${id}`,
        publicationResponse: (url) => {
          expect(url.pathname).toBe(`/api/publications/${kind}/${id}`);
          return Response.json({
            resourceType: kind,
            publicId: published ? 'public_handle' : null,
            publishedAt: published ? '2026-01-01T00:00:00Z' : null,
            publishedRevisionNumber: published ? 1 : null,
          });
        },
      });
      try {
        const preview = await screen.findByRole('complementary', { name: `${label} preview` });
        expect(await within(preview).findByText(published ? 'Public' : 'Private')).toBeTruthy();
        expect(within(preview).queryByText(published ? 'Private' : 'Public')).toBeNull();
      } finally {
        app.dispose();
      }
    });
  }
}

test('switching previews does not reuse visibility while status loads or fails, and retry recovers', async () => {
  const pending = Promise.withResolvers<Response>();
  let entityResponse = pending.promise;
  const app = await renderResourceBrowser({
    path: '/app/pages?resource=page&resourceId=launch',
    publicationResponse: (url) =>
      url.pathname === '/api/publications/entity/owner'
        ? entityResponse
        : Response.json({
            resourceType: 'page',
            publicId: 'public_page',
            publishedAt: '2026-01-01T00:00:00Z',
            publishedRevisionNumber: 1,
          }),
  });
  try {
    const user = userEvent.setup();
    const page = await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    await within(page).findByText('Public');
    await user.click(await within(page).findByRole('link', { name: 'Owner' }));
    const entity = await screen.findByRole('complementary', { name: 'Entity preview' });
    await within(entity).findByText('Loading publication status…');
    expect(within(entity).queryByText('Public')).toBeNull();
    expect(within(entity).queryByText('Private')).toBeNull();

    pending.resolve(Response.json({ error: 'Status unavailable' }, { status: 503 }));
    const retry = await within(entity).findByRole('button', { name: 'Retry publication status' });
    expect(within(entity).queryByText('Public')).toBeNull();
    expect(within(entity).queryByText('Private')).toBeNull();

    entityResponse = Promise.resolve(
      Response.json({ resourceType: 'entity', publicId: null, publishedAt: null }),
    );
    await user.click(retry);
    expect(await within(entity).findByText('Private')).toBeTruthy();
  } finally {
    app.dispose();
  }
});

test('unpublished revision tag opens revisions from the collection and restores browsing', async () => {
  const user = userEvent.setup();
  const app = await renderResourceBrowser({ unpublishedPage: true });
  try {
    const tag = await screen.findByRole('link', { name: 'Unpublished revisions' });
    expect(tag.getAttribute('href')).toBe('/app/pages/launch?view=revisions');
    expect(screen.queryByText('Public')).toBeNull();
    await user.click(tag);
    await waitFor(() =>
      expect(app.router.state.location.search).toMatchObject({
        resource: 'page',
        resourceId: 'launch',
        expanded: true,
        view: 'revisions',
      }),
    );
    expect(app.router.state.location.pathname).toBe('/app/pages');
    expect(await screen.findByRole('tab', { name: 'Revisions', selected: true })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('link', { name: 'Unpublished revisions' })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Launch plan Launch overview' }));
    expect(
      await screen.findByRole('complementary', { name: 'Knowledge page preview' }),
    ).toBeTruthy();
    expect(app.router.state.location.search.view).toBeUndefined();
  } finally {
    app.dispose();
  }
});

for (const { kind, collection, title, id } of [
  { kind: 'page', collection: 'pages', title: 'Launch plan', id: 'launch' },
  { kind: 'entity', collection: 'entities', title: 'Owner', id: 'owner' },
  { kind: 'asset', collection: 'assets', title: 'Launch chart', id: 'chart' },
] as const) {
  test(`${collection} can preview archived resources and unarchive only in full detail`, async () => {
    const app = await renderResourceBrowser({
      path: `/app/${collection}?status=archived&visibility=private`,
      archivedResource: kind,
    });
    try {
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: `Filter ${collection}` }));
      expect(screen.getByRole('tab', { name: 'Archived', selected: true })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Private', selected: true })).toBeTruthy();
      expect(app.router.state.location.search).toMatchObject({
        status: 'archived',
        visibility: 'private',
      });
      await user.keyboard('{Escape}');
      await user.click(
        within(
          screen.getByRole('region', {
            name:
              collection === 'pages' ? 'Pages' : collection === 'entities' ? 'Entities' : 'Assets',
          }),
        ).getByRole('link', { name: new RegExp(title) }),
      );
      const preview = screen.getByRole('complementary', { name: /preview/ });
      await within(preview).findByText('Archived');
      expect(within(preview).queryByRole('button', { name: 'Unarchive' })).toBeNull();
      await user.click(within(preview).getByRole('button', { name: 'Expand' }));
      await screen.findByRole('button', { name: 'Unarchive' });
      expect(screen.queryByRole('button', { name: `Edit ${kind}` })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Unarchive' }));
      await waitFor(() => expect(app.router.state.location.search.resourceId).toBeUndefined());
      await screen.findByText(
        `${kind === 'page' ? 'Page' : kind === 'entity' ? 'Entity' : 'Asset'} unarchived`,
      );
      expect(
        app.requests.some((url) => url.pathname === `/api/${collection}/${id}/unarchive`),
      ).toBe(true);
      expect(
        app.requests.some(
          (url) =>
            url.pathname === `/api/${collection}` && url.searchParams.get('status') === 'archived',
        ),
      ).toBe(true);
      await user.click(screen.getByRole('button', { name: `View ${kind}` }));
      await screen.findByRole('button', { name: `Edit ${kind}` });
      expect(app.router.state.location.pathname).toBe(`/app/${collection}/${id}`);
    } finally {
      app.dispose();
    }
  });

  test(`${collection} keeps archived and public filters selectable and shows no matches`, async () => {
    const app = await renderResourceBrowser({
      path: `/app/${collection}?status=archived&visibility=public`,
      archivedResource: kind,
    });
    try {
      const user = userEvent.setup();
      expect(await screen.findByText(`No ${collection} match these filters.`)).toBeTruthy();
      expect(app.router.state.location.search).toMatchObject({
        status: 'archived',
        visibility: 'public',
      });
      expect(
        app.requests.some(
          (url) =>
            url.pathname === `/api/${collection}` &&
            url.searchParams.get('status') === 'archived' &&
            url.searchParams.get('visibility') === 'public',
        ),
      ).toBe(true);
      await user.click(screen.getByRole('button', { name: `Filter ${collection}` }));
      expect(screen.getByRole('tab', { name: 'Archived', selected: true })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Public', selected: true })).toBeTruthy();
      await user.click(screen.getByRole('tab', { name: 'Private' }));
      await waitFor(() => expect(app.router.state.location.search.visibility).toBe('private'));
      await within(
        screen.getByRole('region', {
          name: collection.charAt(0).toUpperCase() + collection.slice(1),
        }),
      ).findByRole('link', { name: new RegExp(title) });
      expect(app.router.state.location.search.status).toBe('archived');
      await user.click(screen.getByRole('tab', { name: 'Public' }));
      expect(await screen.findByText(`No ${collection} match these filters.`)).toBeTruthy();
      await user.click(screen.getByRole('tab', { name: 'Active' }));
      await waitFor(() => expect(app.router.state.location.search.status).toBeUndefined());
      expect(app.router.state.location.search.visibility).toBe('public');
    } finally {
      app.dispose();
    }
  });
}

test('changing status preserves visibility and page search criteria while clearing selection', async () => {
  const app = await renderResourceBrowser({
    path: '/app/pages?visibility=public&interval=with&resource=page&resourceId=launch',
  });
  try {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Filter pages' }));
    await user.click(screen.getByRole('tab', { name: 'Archived' }));
    await waitFor(() => expect(app.router.state.location.search.status).toBe('archived'));
    expect(app.router.state.location.search.visibility).toBe('public');
    expect(app.router.state.location.search.interval).toBe('with');
    expect(app.router.state.location.search.resourceId).toBeUndefined();
    expect(screen.getByRole('tab', { name: 'Public', selected: true })).toBeTruthy();
  } finally {
    app.dispose();
  }
});

test('collections preserve description search and table sorting from preview through expansion', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections?memberType=entity' });
  const user = userEvent.setup();
  try {
    const search = await screen.findByRole('searchbox', { name: 'Search collections' });
    expect(screen.getByRole('heading', { name: 'Collections' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /New collection/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Filter collections' })).toBeNull();
    const list = within(screen.getByRole('region', { name: 'Collections' }));
    await list.findByRole('link', { name: 'Projects Upcoming launches Status · Due' });
    expect(list.queryByText('5 resources')).toBeNull();
    expect(
      app.requests.some(
        (url) => url.pathname === '/api/collections' && url.searchParams.has('memberType'),
      ),
    ).toBe(false);
    await user.type(search, 'Missing{Enter}');
    await screen.findByText('No collections match your search.');
    await user.clear(search);
    await user.type(search, '  launches  {Enter}');
    const link = await list.findByRole('link', { name: /Projects/ });
    await user.click(link);
    const panel = within(await screen.findByRole('complementary', { name: 'Collection preview' }));
    await panel.findByRole('row', { name: /Owner/ });
    expect(panel.getByRole('heading', { name: 'Projects' })).toBeTruthy();
    expect(panel.getByText('Upcoming launches')).toBeTruthy();
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(app.router.state.location.pathname).toBe('/app/collections');
    expect(screen.queryByText('5 resources')).toBeNull();
    await user.click(panel.getByRole('button', { name: 'Sort by Due' }));
    expect(screen.getByRole('searchbox', { name: 'Search collections' })).toBe(search);
    await user.click(panel.getByRole('button', { name: 'Expand' }));
    const expanded = await screen.findByRole('region', { name: 'Expanded resource' });
    const detail = within(expanded);
    await detail.findByRole('table', { name: 'Projects' });
    expect(document.activeElement).toBe(expanded);
    expect(detail.getByText('Collection')).toBeTruthy();
    expect(detail.getByText('Private')).toBeTruthy();
    expect(detail.getByText('Upcoming launches')).toBeTruthy();
    expect(detail.getByRole('heading', { name: 'Projects', level: 1 })).toBeTruthy();
    expect(detail.getByRole('columnheader', { name: 'Due' }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(app.router.state.location.pathname).toBe('/app/collections/projects');
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(app.router.state.location.search).toMatchObject({
      q: 'launches',
      sort: { property: 'deadline', direction: 'asc' },
    });
    await user.click(detail.getByRole('button', { name: 'Back' }));
    const restored = within(
      await screen.findByRole('complementary', { name: 'Collection preview' }),
    );
    expect(restored.getByRole('columnheader', { name: 'Due' }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(await screen.findByDisplayValue('launches')).toBeTruthy();
    expect(app.router.state.location.search).not.toHaveProperty('memberType');
  } finally {
    app.dispose();
  }
});

test('invalid preview URLs leave the collection list unselected', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections?preview=bad%20id' });
  try {
    await screen.findByRole('link', { name: /Projects/ });
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
    expect(app.requests.some((url) => url.pathname.startsWith('/api/collections/'))).toBe(false);
  } finally {
    app.dispose();
  }
});

test('a restored collection preview stays open while searching the list', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections?preview=projects' });
  const user = userEvent.setup();
  try {
    const panel = within(await screen.findByRole('complementary', { name: 'Collection preview' }));
    await panel.findByRole('row', { name: /Owner/ });
    await user.type(
      screen.getByRole('searchbox', { name: 'Search collections' }),
      'Missing{Enter}',
    );
    await screen.findByText('No collections match your search.');
    expect(panel.getByRole('table', { name: 'Projects' })).toBeTruthy();
    await user.click(panel.getByRole('button', { name: 'Close preview' }));
    expect(app.router.state.location.search).toEqual({ q: 'Missing' });
  } finally {
    app.dispose();
  }
});

test('closing a collection preview returns focus to its card and clears table state', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections?q=launches' });
  const user = userEvent.setup();
  try {
    const link = await screen.findByRole('link', { name: /Projects/ });
    await user.click(link);
    await user.click(await screen.findByRole('button', { name: 'Sort by Due' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(document.activeElement).toBe(link));
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
    expect(link.getAttribute('aria-current')).toBeNull();
    expect(app.router.state.location.search).toEqual({ q: 'launches' });
  } finally {
    app.dispose();
  }
});

test('narrow screens open a collection directly on its full page', async () => {
  const matchMedia = mockNarrowWorkspace();
  const app = await renderResourceBrowser({ path: '/app/collections?q=launches' });
  const user = userEvent.setup();
  try {
    await user.click(await screen.findByRole('link', { name: /Projects/ }));
    await screen.findByRole('table', { name: 'Projects' });
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
    expect(app.router.state.location.pathname).toBe('/app/collections/projects');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByDisplayValue('launches')).toBeTruthy();
    expect(screen.queryByRole('complementary', { name: 'Collection preview' })).toBeNull();
  } finally {
    app.dispose();
    matchMedia.mockRestore();
  }
});

test('moving a column refreshes the collection summary without reloading the member pages', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections' });
  const user = userEvent.setup();
  try {
    await user.click(await screen.findByRole('link', { name: /Projects .*Status · Due/ }));
    await screen.findByRole('row', { name: /Owner/ });
    await user.click(screen.getByRole('button', { name: 'Reorder Status' }));
    await user.click(await screen.findByRole('button', { name: 'Move right' }));
    await waitFor(() =>
      expect(app.collectionUpdates).toEqual([
        { propertyOrder: ['deadline', 'status'], changeMessage: expect.any(String) },
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Close preview' }));
    await user.click(await screen.findByRole('link', { name: /Projects .*Due · Status/ }));
    await screen.findByRole('row', { name: /Owner/ });
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Name',
      'Due',
      'Status',
    ]);
    expect(
      app.requests.filter((url) => url.pathname === '/api/collections/projects/query'),
    ).toHaveLength(1);
  } finally {
    app.dispose();
  }
});

test('collection rows show the assigned entity image or the name initial', async () => {
  const NativeImage = window.Image;
  // Happy DOM skips network image loads. Simulate a decoded image for the assigned asset.
  window.Image = class extends NativeImage {
    override get naturalWidth() {
      return this.src.endsWith('/api/assets/studio-logo/content') ? 1 : 0;
    }
  };
  try {
    const app = await renderResourceBrowser({ path: '/app/collections/projects' });
    try {
      const table = within(await screen.findByRole('table', { name: 'Projects' }));
      const studio = within(await table.findByRole('row', { name: /Studio/ }));
      expect((await studio.findByAltText('')).getAttribute('src')).toBe(
        '/api/assets/studio-logo/content',
      );
      const owner = within(table.getByRole('row', { name: /Owner/ }));
      expect(owner.getByText('O')).toBeTruthy();
    } finally {
      app.dispose();
    }
  } finally {
    window.Image = NativeImage;
  }
});

test('expanding a collection member highlights its section and Back restores the table and preview', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections/projects' });
  const user = userEvent.setup();
  try {
    await user.click(screen.getByRole('button', { name: 'Open sidebar' }));
    const table = within(await screen.findByRole('table', { name: 'Projects' }));
    await user.click(await table.findByRole('link', { name: 'Launch plan' }));
    const preview = await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    expectCurrentDestination('Collections');
    await user.click(within(preview).getByRole('button', { name: 'Expand' }));
    expectCurrentDestination('Pages');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByRole('complementary', { name: 'Knowledge page preview' });
    expect(screen.getByRole('table', { name: 'Projects' })).toBeTruthy();
    expectCurrentDestination('Collections');
  } finally {
    app.dispose();
  }
});

test('collection rows open typed previews without losing the table sort or private properties', async () => {
  const app = await renderResourceBrowser({ path: '/app/collections' });
  const user = userEvent.setup();
  try {
    await user.click(await screen.findByRole('link', { name: /Projects/ }));
    await user.click(await screen.findByRole('button', { name: 'Sort by Due' }));
    for (const [title, kind] of [
      ['Owner', 'entity'],
      ['Launch plan', 'page'],
      ['Research notes', 'record'],
      ['Launch chart', 'asset'],
    ] as const) {
      const table = within(await screen.findByRole('table', { name: 'Projects' }));
      await user.click(await table.findByRole('link', { name: title }));
      const preview = within(await screen.findByRole('complementary', { name: /preview/ }));
      await preview.findByRole('link', { name: 'Projects' });
      expect(preview.getByText('Ready')).toBeTruthy();
      expect(app.router.state.location.pathname).toBe('/app/collections/projects');
      expect(app.router.state.location.search).toMatchObject({
        sort: { property: 'deadline', direction: 'asc' },
        resource: kind,
      });
      await user.click(preview.getByRole('button', { name: 'Close preview' }));
    }
  } finally {
    app.dispose();
  }
});

test('asset details show the original capture time separately from the upload', async () => {
  const captured = '2024-06-02T09:34:12.000Z';
  const app = await renderResourceBrowser({
    path: '/app/assets/chart',
    assetSourceCreatedAt: new Date(captured),
  });
  try {
    const label = await screen.findByText('Captured');
    expect(label.nextElementSibling?.querySelector('time')?.dateTime).toBe(captured);
  } finally {
    app.dispose();
  }
});
