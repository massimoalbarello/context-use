import { expect, test } from 'bun:test';
import { Elysia, StatusMap } from 'elysia';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { elysiaErrorHandler } from '#backend/lib/errors.ts';
import type { HypermediaRetrievalResults } from '#backend/models/hypermedia-retrieval/model.ts';
import { temporalBoundsFrom } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import { createHypermediaSearchController } from '#backend/routes/api/hypermedia/search/controller.ts';
import type { HypermediaRetrievalServiceContract } from '#backend/services/hypermedia-retrieval/service.ts';
import { unusedMcpProtection } from '../../support/mcp.ts';
import { expectNoInternalResourceIds } from '../../support/public-api.ts';

const timestamp = '2026-01-01T00:00:00.000Z';

function searchApp(retrievalService: Pick<HypermediaRetrievalServiceContract, 'search'>) {
  const auth: Auth = {
    passkeyOrigins: [],
    handler: async () => new Response(null, { status: StatusMap['Not Found'] }),
    protectMcpRequest: unusedMcpProtection,
    getSession: ({ headers }) => {
      const ownerId = headers.get('test-owner');
      if (!ownerId) {
        return Promise.resolve(null);
      }
      const date = new Date(timestamp);
      return Promise.resolve({
        user: {
          id: ownerId,
          name: 'Owner',
          email: 'owner@example.com',
          emailVerified: true,
          createdAt: date,
          updatedAt: date,
        },
        session: {
          id: 'session',
          userId: ownerId,
          token: 'token',
          expiresAt: date,
          createdAt: date,
          updatedAt: date,
        },
      });
    },
  };
  return new Elysia()
    .onError(elysiaErrorHandler)
    .use(createHypermediaSearchController({ auth, retrievalService }));
}

test.each([null, timestamp])(
  'HTTP search maps publication state %s to resource previews without internal identifiers',
  async (publishedAt) => {
    const dates = { createdAt: timestamp, updatedAt: timestamp };
    const result: HypermediaRetrievalResults = {
      results: [
        {
          resourceType: 'entity',
          matchExcerpt: 'Researches retrieval.',
          entity: {
            archivedAt: null,
            publicId: 'stable-public-handle',
            publishedAt,
            id: 'private-entity-id',
            readableId: 'luca',
            name: 'Luca',
            description: 'Researches retrieval.',
            entityType: 'person',
            isSelf: false,
            image: null,
            ...dates,
          },
        },
        {
          resourceType: 'knowledge_page',
          matchExcerpt: 'A sentence deep in the page.',
          knowledgePage: {
            archivedAt: null,
            publicId: 'stable-public-handle',
            publishedAt,
            publishedRevisionNumber: null,
            id: 'private-page-id',
            readableId: 'research',
            title: 'Research',
            excerpt: 'An overview.',
            temporalCoverage: '2026',
            revisionNumber: 1,
            ...dates,
          },
        },
        {
          resourceType: 'asset',
          matchExcerpt: null,
          asset: {
            archivedAt: null,
            publicId: 'stable-public-handle',
            publishedAt,
            id: 'private-asset-id',
            readableId: 'chart',
            name: 'Chart',
            mediaType: 'image/png',
            extension: 'png',
            sizeBytes: 42,
            sourceCreatedAt: timestamp,
            ...dates,
          },
        },
        {
          resourceType: 'record',
          matchExcerpt: 'The meeting discusses retrieval.',
          record: {
            publicId: 'stable-public-handle',
            publishedAt,
            readableId: 'meeting',
            title: 'Meeting',
            sourceCreatedAt: timestamp,
            sourceUpdatedAt: null,
            sourceOccurredAt: null,
            ...dates,
            source: { provider: 'granola', kind: 'meeting', id: 'source-meeting', url: null },
          },
        },
      ],
      totalMatches: 8,
      truncated: true,
    };
    const app = searchApp({ search: async () => result });
    const response = await app.handle(
      new Request('http://localhost/hypermedia/search?query=research', {
        headers: { 'test-owner': 'owner-a' },
      }),
    );
    expect(response.status).toBe(StatusMap.OK);
    const body = await response.json();
    expect(body).toMatchObject({
      totalMatches: 8,
      truncated: true,
      results: [
        {
          resourceType: 'entity',
          address: 'context-use://entity/luca',
          entity: { readableId: 'luca', entityType: 'person', publishedAt },
        },
        {
          resourceType: 'knowledge_page',
          address: 'context-use://page/research',
          matchExcerpt: 'A sentence deep in the page.',
          knowledgePage: { publishedAt },
        },
        { resourceType: 'asset', address: 'context-use://asset/chart', asset: { publishedAt } },
        {
          resourceType: 'record',
          address: 'context-use://record/meeting',
          record: { source: { provider: 'granola', kind: 'meeting' }, publishedAt },
        },
      ],
    });
    expectNoInternalResourceIds(body);
    expect(JSON.stringify(body)).not.toContain('private-');
    expect(JSON.stringify(body)).not.toContain('stable-public-handle');
  },
);

test('HTTP search passes the authenticated owner and typed narrowing filters to the shared pipeline', async () => {
  const app = searchApp({
    search: (input) => {
      expect(input).toEqual({
        ownerId: 'owner-b',
        query: 'project',
        resourceTypes: ['knowledge_page', 'record'],
        limit: 7,
        filters: {
          status: undefined,
          visibility: 'private',
          entity: { type: undefined },
          knowledgePage: { interval: 'with', temporalBounds: temporalBoundsFrom('2026') },
          asset: { kind: 'entity_image' },
          record: {
            provider: 'granola',
            kind: 'meeting',
            createdFrom: '2026-01-01T00:00:00.000Z',
            createdTo: '2026-02-01T00:00:00.000Z',
            updatedFrom: '2026-03-01T00:00:00.000Z',
            updatedTo: '2026-04-01T00:00:00.000Z',
          },
        },
      });
      return Promise.resolve({ results: [], totalMatches: 0, truncated: false });
    },
  });
  const query = new URLSearchParams({
    query: 'project',
    visibility: 'private',
    resourceTypes: 'knowledge_page,record',
    limit: '7',
    interval: 'with',
    time: '2026',
    assetKind: 'entity_image',
    recordProvider: ' granola ',
    recordKind: ' meeting ',
    recordCreatedFrom: '2025-12-31T19:00:00-05:00',
    recordCreatedTo: '2026-02-01T00:00:00Z',
    recordUpdatedFrom: '2026-03-01T00:00:00Z',
    recordUpdatedTo: '2026-04-01T00:00:00Z',
  });
  const response = await app.handle(
    new Request(`http://localhost/hypermedia/search?${query}`, {
      headers: { 'test-owner': 'owner-b' },
    }),
  );
  expect(response.status).toBe(StatusMap.OK);
  expect(await response.json()).toEqual({ results: [], totalMatches: 0, truncated: false });
});

test('HTTP search rejects unauthenticated or invalid queries before reaching the pipeline', async () => {
  const app = searchApp({
    search: () => {
      throw new Error('Unexpected retrieval');
    },
  });
  const unauthorized = await app.handle(
    new Request('http://localhost/hypermedia/search?query=research'),
  );
  expect(unauthorized.status).toBe(StatusMap.Unauthorized);
  for (const query of [
    '',
    'query=%20',
    'query=research&entityType=event',
    'query=research&visibility=published',
    'query=research&visibility=public,private',
    'query=research&entityType=person,location',
    'query=research&limit=0',
    'query=research&limit=2.5',
    'query=research&limit=51',
    'query=research&resourceTypes=object',
    'query=research&resourceTypes=entity,object',
    'query=research&time=invalid',
    'query=research&recordKind=%20',
    'query=research&recordCreatedFrom=invalid',
    'query=research&recordCreatedFrom=2026-02-01&recordCreatedTo=2026-01-01',
    'query=research&recordUpdatedFrom=2026-01-01&recordUpdatedTo=2026-01-01',
  ]) {
    const response = await app.handle(
      new Request(`http://localhost/hypermedia/search?${query}`, {
        headers: { 'test-owner': 'owner-a' },
      }),
    );
    expect(response.status).toBe(StatusMap['Bad Request']);
  }
});

test('a source date alone restricts the shared pipeline to records', async () => {
  const app = searchApp({
    search: (input) => {
      expect(input.filters?.record).toMatchObject({ createdFrom: '2026-01-01T00:00:00.000Z' });
      return Promise.resolve({ results: [], totalMatches: 0, truncated: false });
    },
  });
  const response = await app.handle(
    new Request('http://localhost/hypermedia/search?query=research&recordCreatedFrom=2026-01-01', {
      headers: { 'test-owner': 'owner-a' },
    }),
  );
  expect(response.status).toBe(StatusMap.OK);
});
