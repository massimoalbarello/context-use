import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StatusMap } from 'elysia';
import { createSqliteDatabase } from '#backend/db/client.ts';
import { runMigrations } from '#backend/db/migrate.ts';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { OWNER_SYNTHETIC_EMAIL, OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { LocalStorage } from '#backend/lib/storage/local-storage.ts';
import { MAX_DESCRIPTION } from '#backend/models/collections/model.ts';
import { ENTITY_TYPES, type Entity } from '#backend/models/entities/model.ts';
import { MAX_KNOWLEDGE_PAGE_CHARACTERS } from '#backend/models/knowledge-pages/model.ts';
import { temporalBoundsFrom } from '#backend/models/knowledge-pages/temporal-coverage.ts';
import { READABLE_ID_SUFFIX_LENGTH } from '#backend/models/readable-ids/model.ts';
import { AssetsRepository } from '#backend/repositories/assets/repository.ts';
import { CollectionsRepository } from '#backend/repositories/collections/repository.ts';
import { EntitiesRepository } from '#backend/repositories/entities/repository.ts';
import { HealthRepository } from '#backend/repositories/health/repository.ts';
import { HistoryRepository } from '#backend/repositories/history/repository.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { KnowledgeProfilesRepository } from '#backend/repositories/knowledge-profiles/repository.ts';
import { OwnerRegistrationRepository } from '#backend/repositories/owner-registration/repository.ts';
import { AssetsService } from '#backend/services/assets/service.ts';
import { CollectionsService } from '#backend/services/collections/service.ts';
import { EntitiesService } from '#backend/services/entities/service.ts';
import { HealthService } from '#backend/services/health/service.ts';
import { HistoryService } from '#backend/services/history/service.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';
import { KnowledgeProfilesService } from '#backend/services/knowledge-profiles/service.ts';
import { OwnerRegistrationService } from '#backend/services/owner-registration/service.ts';
import type { FrontendAssetsServiceContract } from '../../../../apps/web/server/frontend-assets/service.ts';
import {
  unusedApiKeysService,
  unusedManagedSyncsService,
  unusedPublicationApprovalService,
  unusedPublicResourcesService,
  unusedPublicSiteService,
  unusedRecordsService,
  unusedSyncFetch,
} from '../../../../packages/context-use/test/support/app.ts';
import { createTestHypermediaRetrievalService } from '../../../../packages/context-use/test/support/hypermedia-retrieval.ts';
import {
  testMcpServerUrl,
  unusedAssetTransferCapabilities,
  unusedMcpClientAuthorizationsService,
  unusedMcpProtection,
  unusedMcpTransport,
} from '../../../../packages/context-use/test/support/mcp.ts';
import { expectNoInternalResourceIds } from '../../../../packages/context-use/test/support/public-api.ts';
import { createApp } from '../../support/instance.ts';

const EXPECTED_ENTITY_COUNT = 4;
const EXPECTED_PAGE_COUNT = 5;
const EXPECTED_TEMPORAL_PAGE_COUNT = 3;
const EXPECTED_SECOND_PAGE_OFFSET = 4;
const EXPECTED_FILTERED_PAGE_COUNT = 3;
const EXPECTED_GROWTH_REVISION_COUNT = 3;
const EXPECTED_CURRENT_MENTION_COUNT = 5;
const LARGE_PAGE_CONTENT_LENGTH = 1_000_001;

const frontendAssetsService: FrontendAssetsServiceContract = {
  routes: () => new Map(),
  fallback: () => null,
};

function ownerAuth(): Auth {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  return {
    passkeyOrigins: ['http://localhost'],
    handler: async () => new Response(null, { status: StatusMap['Not Found'] }),
    getSession: async () => ({
      user: {
        id: OWNER_USER_ID,
        name: 'Owner',
        email: OWNER_SYNTHETIC_EMAIL,
        emailVerified: true,
        createdAt,
        updatedAt: createdAt,
      },
      session: {
        id: 'session-id',
        userId: OWNER_USER_ID,
        token: 'session-token',
        expiresAt: new Date('2027-01-01T00:00:00.000Z'),
        createdAt,
        updatedAt: createdAt,
      },
    }),
    protectMcpRequest: unusedMcpProtection,
  };
}

function jsonRequest({
  method,
  path,
  body,
}: {
  method: string;
  path: string;
  body?: unknown;
}): Request {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    body = { changeMessage: 'Updated test context', ...(body as object | undefined) };
  }
  return new Request(`http://localhost/api${path}`, {
    method,
    headers:
      body === undefined
        ? undefined
        : { origin: 'http://localhost', 'content-type': 'application/json' },
    body:
      body === undefined
        ? undefined
        : JSON.stringify({ changeMessage: 'Updated test context', ...(body as object) }),
  });
}

async function knowledgeApp() {
  const dataFolder = await mkdtemp(join(tmpdir(), 'context-use-knowledge-test-'));
  const database = await createSqliteDatabase({ dataFolder });

  const dispose = async () => {
    await database.close();
    await rm(dataFolder, { recursive: true, force: true });
  };
  try {
    await runMigrations({ db: database });
    const timestamp = '2026-01-01T00:00:00.000Z';
    await database`
      insert into "auth_user"
        ("id", "name", "email", "emailVerified", "createdAt", "updatedAt")
      values
        (${OWNER_USER_ID}, 'Owner', ${OWNER_SYNTHETIC_EMAIL}, 1, ${timestamp}, ${timestamp})
    `;

    const pagesRepository = new KnowledgePagesRepository(database);
    const assetsRepository = new AssetsRepository(database);
    const entitiesRepository = new EntitiesRepository(database);
    const collectionsService = new CollectionsService(new CollectionsRepository(database));
    const storage = new LocalStorage(join(dataFolder, 'objects'));
    const retrieval = createTestHypermediaRetrievalService({ database, storage });
    const pagesService = new KnowledgePagesService({
      pages: pagesRepository,
      storage,
    });
    const app = createApp({
      publicOwnerId: 'owner-a',
      publicSiteService: unusedPublicSiteService,
      publicationApprovalService: unusedPublicationApprovalService,
      publicResourcesService: unusedPublicResourcesService,
      historyService: new HistoryService(new HistoryRepository(database)),
      managedSyncsService: unusedManagedSyncsService,
      syncFetch: unusedSyncFetch,
      retrievalService: retrieval,
      auth: ownerAuth(),
      assetsService: new AssetsService({
        assets: assetsRepository,
        storage,
      }),
      assetTransferCapabilities: unusedAssetTransferCapabilities,
      frontendAssetsService,
      entitiesService: new EntitiesService({
        assets: assetsRepository,
        entities: entitiesRepository,
      }),
      healthService: new HealthService(new HealthRepository(database)),
      mcpClientAuthorizationsService: unusedMcpClientAuthorizationsService,
      mcpServerUrl: testMcpServerUrl,
      mcpTransport: unusedMcpTransport,
      ownerRegistrationService: new OwnerRegistrationService({
        registration: new OwnerRegistrationRepository(database),
        setupCodeRequired: false,
      }),
      pagesService,
      collectionsService,
      profilesService: new KnowledgeProfilesService(new KnowledgeProfilesRepository(database)),
      recordsService: unusedRecordsService,
      apiKeysService: unusedApiKeysService,
    });

    return {
      app,
      database,
      storage,
      pagesService,
      collectionsService,
      entitiesRepository,
      pagesRepository,
      timestamp,
      [Symbol.asyncDispose]: dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}

test('entity and page APIs maintain owner-scoped knowledge and references', async () => {
  const fixture = await knowledgeApp();
  try {
    const { app, database, storage, pagesService, entitiesRepository, pagesRepository, timestamp } =
      fixture;
    for (const changeMessage of [undefined, '', '   ']) {
      const response = await app.handle(
        new Request('http://localhost/api/entities', {
          method: 'POST',
          headers: { origin: 'http://localhost', 'content-type': 'application/json' },
          body: JSON.stringify({
            name: 'Rejected entity',
            description: 'Must not be persisted',
            changeMessage,
          }),
        }),
      );
      expect(response.status).toBe(StatusMap['Bad Request']);
    }
    const emptyHistory = await app.handle(new Request('http://localhost/api/history'));
    expect(await emptyHistory.json()).toEqual({ items: [], nextCursor: null });
    const invalidCursor = await app.handle(
      new Request('http://localhost/api/history?cursor=invalid'),
    );
    expect(invalidCursor.status).toBe(StatusMap['Bad Request']);
    const invalidResourceType = await app.handle(
      new Request('http://localhost/api/history?resourceType=unknown'),
    );
    expect(invalidResourceType.status).toBe(StatusMap['Bad Request']);

    const profileResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/profile',
        body: {
          name: 'Test Owner',
          description: 'The person whose private knowledge base this is.',
        },
      }),
    );
    expect(profileResponse.status).toBe(StatusMap.Created);
    expect(await profileResponse.clone().json()).toMatchObject({
      selfEntity: { entityType: 'person' },
    });
    expectNoInternalResourceIds(await profileResponse.clone().json());
    expect(await profileResponse.json()).toEqual({
      selfEntity: expect.objectContaining({
        readableId: 'test-owner',
        name: 'Test Owner',
        isSelf: true,
      }),
    });

    const updatedProfileEntityResponse = await app.handle(
      jsonRequest({
        method: 'PATCH',
        path: '/entities/test-owner',
        body: {
          name: 'Test Owner',
          description: 'The person represented as self inside this private knowledge base.',
          entityType: null,
        },
      }),
    );
    expect(updatedProfileEntityResponse.status).toBe(StatusMap.OK);
    expect(await updatedProfileEntityResponse.json()).toEqual(
      expect.objectContaining({ readableId: 'test-owner', isSelf: true, entityType: 'person' }),
    );

    const nonAsciiNameResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/entities',
        body: {
          name: '東京',
          description: 'A place whose name still receives a stable derived address.',
        },
      }),
    );
    expect(nonAsciiNameResponse.status).toBe(StatusMap.Created);
    expect(await nonAsciiNameResponse.json()).toEqual(
      expect.objectContaining({ readableId: 'u-6771-4eac', name: '東京' }),
    );

    const entityResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/entities',
        body: {
          name: 'Luca Bianchi',
          description: 'Product lead.',
        },
      }),
    );
    expect(entityResponse.status).toBe(StatusMap.Created);
    expectNoInternalResourceIds(await entityResponse.json());

    const entityConflictResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/entities',
        body: {
          name: 'Luca Bianchi',
          description: 'A different person with the same name and a distinct role.',
        },
      }),
    );
    expect(entityConflictResponse.status).toBe(StatusMap.Conflict);
    expect(await entityConflictResponse.json()).toEqual({
      error:
        'An entity with this name already exists. Use a more specific name or keep this name anyway.',
      nameConflict: true,
    });

    const distinguishedEntityResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/entities',
        body: {
          name: 'Luca Bianchi',
          description: 'A different person with the same name and a distinct role.',
          allowDuplicate: true,
        },
      }),
    );
    expect(distinguishedEntityResponse.status).toBe(StatusMap.Created);
    const distinguishedEntity = (await distinguishedEntityResponse.json()) as {
      readableId: string;
    };
    expect(distinguishedEntity.readableId).toMatch(/^luca-bianchi-[a-f0-9]{6}$/);

    const firstEntityPageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities?limit=2&offset=0' }),
    );
    expect(firstEntityPageResponse.status).toBe(StatusMap.OK);
    const firstEntityPage = (await firstEntityPageResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(firstEntityPage.items).toHaveLength(2);
    expect(firstEntityPage.total).toBe(EXPECTED_ENTITY_COUNT);
    expect(firstEntityPage.nextOffset).toBe(2);

    const secondEntityPageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities?limit=2&offset=2' }),
    );
    const secondEntityPage = (await secondEntityPageResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(secondEntityPage.items).toHaveLength(2);
    expect(secondEntityPage.total).toBe(EXPECTED_ENTITY_COUNT);
    expect(secondEntityPage.nextOffset).toBeNull();
    expect(secondEntityPage.items[0]?.readableId).not.toBe(firstEntityPage.items[0]?.readableId);
    expect(secondEntityPage.items[0]?.readableId).not.toBe(firstEntityPage.items[1]?.readableId);
    expectNoInternalResourceIds(firstEntityPage);
    expectNoInternalResourceIds(secondEntityPage);

    const searchedEntityPageResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: `/hypermedia/search?resourceTypes=entity&limit=7&query=${distinguishedEntity.readableId.slice(-READABLE_ID_SUFFIX_LENGTH)}`,
      }),
    );
    expect(await searchedEntityPageResponse.json()).toEqual({
      results: [
        expect.objectContaining({
          resourceType: 'entity',
          entity: expect.objectContaining({ readableId: distinguishedEntity.readableId }),
        }),
      ],
      totalMatches: 1,
      truncated: false,
    });

    const temporalEntityResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/entities',
        body: { name: 'Temporal subject', description: 'Subject used to verify related history.' },
      }),
    );
    expect(temporalEntityResponse.status).toBe(StatusMap.Created);

    const growthResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          temporalCoverage: '2025-03/2025-08',
          markdown: `# Growth playbook

[Luca](context-use://entity/luca-bianchi) owns this feedback system with [Test Owner](context-use://entity/test-owner).

## Feedback loop

Every observation changes the next action.`,
        },
      }),
    );
    expect(growthResponse.status).toBe(StatusMap.Created);
    const growth = (await growthResponse.json()) as {
      excerpt: string;
      temporalCoverage: string | null;
      revisionNumber: number;
      mentions: Array<{ readableId: string }>;
    };
    expectNoInternalResourceIds(growth);
    expect(growth.excerpt).toBe('Luca owns this feedback system with Test Owner.');
    expect(growth.temporalCoverage).toBe('2025-03/2025-08');
    if (growth.temporalCoverage === null) {
      throw new Error('Temporal page response omitted its coverage');
    }
    expect(growth.revisionNumber).toBe(1);
    const beforeRejectedWrite = await pagesService.detail({
      ownerId: OWNER_USER_ID,
      readableId: 'growth-playbook',
    });
    for (const [method, contentLength] of [
      ['POST', MAX_KNOWLEDGE_PAGE_CHARACTERS],
      ['PUT', MAX_KNOWLEDGE_PAGE_CHARACTERS],
      ['POST', LARGE_PAGE_CONTENT_LENGTH],
      ['PUT', LARGE_PAGE_CONTENT_LENGTH],
    ] as const) {
      const oversizedResponse = await app.handle(
        jsonRequest({
          method,
          path: method === 'POST' ? '/pages' : '/pages/growth-playbook',
          body: {
            markdown: `# Oversized write\n\n${'x'.repeat(contentLength)}`,
            expectedRevisionNumber: 1,
          },
        }),
      );
      expect(oversizedResponse.status).toBe(StatusMap['Bad Request']);
      expect(await oversizedResponse.json()).toEqual({
        error: expect.stringContaining('Split the content semantically into self-contained pages'),
      });
    }
    expect(
      await pagesService.detail({ ownerId: OWNER_USER_ID, readableId: 'growth-playbook' }),
    ).toEqual(beforeRejectedWrite);
    expect(growth.mentions.map(({ readableId }) => readableId)).toEqual([
      'luca-bianchi',
      'test-owner',
    ]);
    const [storedTemporalProjection] = await database<
      Array<{
        temporalCoverage: string | null;
        temporalStartMs: number;
        temporalEndExclusiveMs: number | null;
      }>
    >`
      select revision."temporal_coverage" as "temporalCoverage",
        revision."temporal_start_ms" as "temporalStartMs",
        revision."temporal_end_exclusive_ms" as "temporalEndExclusiveMs"
      from "knowledge_page" page
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where page."owner_id" = ${OWNER_USER_ID} and page."readable_id" = 'growth-playbook'
    `;
    const expectedTemporalBounds = temporalBoundsFrom(growth.temporalCoverage);
    expect(storedTemporalProjection).toEqual({
      temporalCoverage: growth.temporalCoverage,
      temporalStartMs: expectedTemporalBounds.start,
      temporalEndExclusiveMs: expectedTemporalBounds.end,
    });

    const invalidTemporalCoverageResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          markdown: '# Impossible date\n\nThis page must not be stored.',
          temporalCoverage: '2026-02-29',
        },
      }),
    );
    expect(invalidTemporalCoverageResponse.status).toBe(StatusMap['Bad Request']);
    expect(await invalidTemporalCoverageResponse.json()).toEqual({
      error: expect.stringContaining('Use YYYY'),
    });

    const pageConflictResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: { markdown: '# Growth playbook\n\nA different page with the same title.' },
      }),
    );
    expect(pageConflictResponse.status).toBe(StatusMap.Conflict);
    expect(await pageConflictResponse.json()).toEqual({
      error:
        'A page with this title already exists. Use a more specific title or keep this title anyway.',
      nameConflict: true,
    });

    const duplicatePageResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          markdown: '# Growth playbook\n\nA different page with the same title.',
          allowDuplicate: true,
        },
      }),
    );
    expect(duplicatePageResponse.status).toBe(StatusMap.Created);
    const duplicatePage = (await duplicatePageResponse.json()) as { readableId: string };
    expect(duplicatePage.readableId).toMatch(/^growth-playbook-[a-f0-9]{6}$/);

    const rhythmResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          temporalCoverage: '2025~',
          markdown: `# Operating rhythm

[Temporal subject](context-use://entity/temporal-subject) uses the [feedback loop](context-use://page/growth-playbook#feedback-loop) every Friday.`,
        },
      }),
    );
    expect(rhythmResponse.status).toBe(StatusMap.Created);

    const ongoingResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          temporalCoverage: '2024-11?/..',
          markdown:
            '# Current programme\n\n[Temporal subject](context-use://entity/temporal-subject) remains evidenced and ongoing.',
        },
      }),
    );
    expect(ongoingResponse.status).toBe(StatusMap.Created);

    const semanticResponse = await app.handle(
      jsonRequest({
        method: 'POST',
        path: '/pages',
        body: {
          markdown:
            '# Alpha principles\n\n[Temporal subject](context-use://entity/temporal-subject) and [Test Owner](context-use://entity/test-owner) share semantic guidance with no asserted interval.',
        },
      }),
    );
    expect(semanticResponse.status).toBe(StatusMap.Created);

    // Give collection ordering deterministic update times independent of coverage and title.
    for (const [index, readableId] of [
      'growth-playbook',
      duplicatePage.readableId,
      'operating-rhythm',
      'current-programme',
      'alpha-principles',
    ].entries()) {
      await database`update "knowledge_page" set "updated_at" = ${`2026-01-0${index + 1}T00:00:00.000Z`}
        where "owner_id" = ${OWNER_USER_ID} and "readable_id" = ${readableId}`;
    }

    const firstKnowledgePageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?limit=2&offset=0' }),
    );
    const firstKnowledgePage = (await firstKnowledgePageResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(firstKnowledgePage.items).toHaveLength(2);
    expect(firstKnowledgePage.total).toBe(EXPECTED_PAGE_COUNT);
    expect(firstKnowledgePage.nextOffset).toBe(2);
    expect(firstKnowledgePage.items.map(({ readableId }) => readableId)).toEqual([
      'alpha-principles',
      'current-programme',
    ]);

    const secondKnowledgePageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?limit=2&offset=2' }),
    );
    const secondKnowledgePage = (await secondKnowledgePageResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(secondKnowledgePage.items).toHaveLength(2);
    expect(secondKnowledgePage.total).toBe(EXPECTED_PAGE_COUNT);
    expect(secondKnowledgePage.nextOffset).toBe(EXPECTED_SECOND_PAGE_OFFSET);
    expect(secondKnowledgePage.items.map(({ readableId }) => readableId)).toEqual([
      'operating-rhythm',
      duplicatePage.readableId,
    ]);
    const thirdKnowledgePageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?limit=2&offset=4' }),
    );
    const thirdKnowledgePage = (await thirdKnowledgePageResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(thirdKnowledgePage.items.map(({ readableId }) => readableId)).toEqual([
      'growth-playbook',
    ]);
    expect(thirdKnowledgePage.total).toBe(EXPECTED_PAGE_COUNT);
    expect(thirdKnowledgePage.nextOffset).toBeNull();
    expectNoInternalResourceIds(firstKnowledgePage);
    expectNoInternalResourceIds(secondKnowledgePage);
    expectNoInternalResourceIds(thirdKnowledgePage);
    expect(
      [
        ...firstKnowledgePage.items.map(({ readableId }) => readableId),
        ...secondKnowledgePage.items.map(({ readableId }) => readableId),
        ...thirdKnowledgePage.items.map(({ readableId }) => readableId),
      ].sort(),
    ).toEqual(
      [
        'alpha-principles',
        'current-programme',
        'growth-playbook',
        duplicatePage.readableId,
        'operating-rhythm',
      ].sort(),
    );

    const pagesWithoutIntervalsResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?interval=without' }),
    );
    expect(pagesWithoutIntervalsResponse.status).toBe(StatusMap.OK);
    const pagesWithoutIntervals = (await pagesWithoutIntervalsResponse.json()) as {
      items: Array<{ readableId: string; temporalCoverage: string | null }>;
      total: number;
    };
    expect(pagesWithoutIntervals.items.map(({ readableId }) => readableId)).toEqual([
      'alpha-principles',
      duplicatePage.readableId,
    ]);
    expect(
      pagesWithoutIntervals.items.every(({ temporalCoverage }) => temporalCoverage === null),
    ).toBe(true);
    expect(pagesWithoutIntervals.total).toBe(2);

    const pagesWithIntervalsResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?interval=with' }),
    );
    expect(pagesWithIntervalsResponse.status).toBe(StatusMap.OK);
    const pagesWithIntervals = (await pagesWithIntervalsResponse.json()) as {
      items: Array<{ readableId: string; temporalCoverage: string | null }>;
      total: number;
    };
    expect(pagesWithIntervals.items.map(({ readableId }) => readableId)).toEqual([
      'current-programme',
      'operating-rhythm',
      'growth-playbook',
    ]);
    expect(
      pagesWithIntervals.items.every(({ temporalCoverage }) => temporalCoverage !== null),
    ).toBe(true);
    expect(pagesWithIntervals.total).toBe(EXPECTED_TEMPORAL_PAGE_COUNT);

    const invalidPageIntervalResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?interval=sometimes' }),
    );
    expect(invalidPageIntervalResponse.status).toBe(StatusMap['Bad Request']);

    const overlappingPagesResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?limit=2&offset=0&time=2025-04' }),
    );
    const overlappingPages = (await overlappingPagesResponse.json()) as {
      items: Array<{ readableId: string }>;
      total: number;
      nextOffset: number | null;
    };
    expect(overlappingPages.items.map(({ readableId }) => readableId)).toEqual([
      'current-programme',
      'operating-rhythm',
    ]);
    expect(overlappingPages.total).toBe(EXPECTED_FILTERED_PAGE_COUNT);
    expect(overlappingPages.nextOffset).toBe(2);

    const remainingOverlappingPagesResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?limit=2&offset=2&time=2025-04' }),
    );
    expect(await remainingOverlappingPagesResponse.json()).toEqual({
      items: [expect.objectContaining({ readableId: 'growth-playbook' })],
      total: EXPECTED_FILTERED_PAGE_COUNT,
      nextOffset: null,
    });

    const futurePagesResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?time=2026' }),
    );
    expect(await futurePagesResponse.json()).toEqual({
      items: [expect.objectContaining({ readableId: 'current-programme' })],
      total: 1,
      nextOffset: null,
    });

    const noOverlapResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?time=2024-01/2024-10' }),
    );
    expect(await noOverlapResponse.json()).toEqual({
      items: [],
      total: 0,
      nextOffset: null,
    });

    const invalidTimeFilterResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?time=2025-13' }),
    );
    expect(invalidTimeFilterResponse.status).toBe(StatusMap['Bad Request']);
    expect(await invalidTimeFilterResponse.json()).toEqual({
      error: expect.stringContaining('Use YYYY'),
    });

    const temporalEntityDetailResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities/temporal-subject' }),
    );
    expect(await temporalEntityDetailResponse.json()).not.toHaveProperty('pages');
    const mentioningPagesResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/pages?entityReadableId=temporal-subject&order=timeline&limit=1',
      }),
    );
    expect(mentioningPagesResponse.status).toBe(StatusMap.OK);
    expect(await mentioningPagesResponse.json()).toMatchObject({
      items: [expect.objectContaining({ readableId: 'alpha-principles' })],
      total: 3,
      nextOffset: 1,
    });
    const nextMentions = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/pages?entityReadableId=temporal-subject&order=timeline&offset=1&limit=2',
      }),
    );
    expect(await nextMentions.json()).toMatchObject({
      items: [{ readableId: 'current-programme' }, { readableId: 'operating-rhythm' }],
      total: 3,
      nextOffset: null,
    });
    const missingEntityPages = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?entityReadableId=missing-entity' }),
    );
    expect(await missingEntityPages.json()).toEqual({ items: [], total: 0, nextOffset: null });
    const temporalEntityPreviewResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/entities/temporal-subject/preview',
      }),
    );
    expect(temporalEntityPreviewResponse.status).toBe(StatusMap.OK);
    expect(await temporalEntityPreviewResponse.json()).toEqual({
      collections: null,
      collectionDefinitions: [],
      archivedAt: null,
      name: 'Temporal subject',
      description: 'Subject used to verify related history.',
      image: null,
    });

    const knowledgePagePreviewResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages/growth-playbook/preview' }),
    );
    expect(knowledgePagePreviewResponse.status).toBe(StatusMap.OK);
    expect(await knowledgePagePreviewResponse.json()).toEqual(
      expect.not.objectContaining({ revisions: expect.anything(), backlinks: expect.anything() }),
    );

    const searchedKnowledgePageResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/hypermedia/search?resourceTypes=knowledge_page&limit=7&query=growth',
      }),
    );
    expect(await searchedKnowledgePageResponse.json()).toEqual({
      results: [
        expect.objectContaining({
          resourceType: 'knowledge_page',
          knowledgePage: expect.objectContaining({
            readableId: duplicatePage.readableId,
            excerpt: 'A different page with the same title.',
          }),
        }),
        expect.objectContaining({
          resourceType: 'knowledge_page',
          knowledgePage: expect.objectContaining({
            readableId: 'growth-playbook',
            excerpt: 'Luca owns this feedback system with Test Owner.',
          }),
        }),
      ],
      totalMatches: 2,
      truncated: false,
    });

    const linkedGrowthResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages/growth-playbook' }),
    );
    const linkedGrowth = (await linkedGrowthResponse.json()) as {
      backlinks: Array<{ page: { readableId: string }; fragment: string | null }>;
    };
    expectNoInternalResourceIds(linkedGrowth);
    expect(linkedGrowth.backlinks).toEqual([
      {
        page: expect.objectContaining({ readableId: 'operating-rhythm' }),
        fragment: 'feedback-loop',
      },
    ]);

    const renamedOwnerResponse = await app.handle(
      jsonRequest({
        method: 'PATCH',
        path: '/entities/test-owner',
        body: {
          name: 'Renamed Test Owner',
          description: 'The person represented as self inside this private knowledge base.',
        },
      }),
    );
    expect(renamedOwnerResponse.status).toBe(StatusMap.OK);

    const updateResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/growth-playbook',
        body: {
          expectedRevisionNumber: 1,
          markdown: `# Growth playbook

[Luca](context-use://entity/luca-bianchi) owns the live account.

## Feedback loop

Revise the current knowledge instead of appending snapshots.`,
        },
      }),
    );
    expect(updateResponse.status).toBe(StatusMap.OK);
    const updatedPage = (await updateResponse.json()) as {
      excerpt: string;
      revisionNumber: number;
      revisions: Array<{
        revisionNumber: number;
        title: string;
        temporalCoverage: string | null;
        author: { kind: 'owner' | 'mcp_client'; name: string };
      }>;
    };
    expect(updatedPage.revisionNumber).toBe(2);
    expect(updatedPage.excerpt).toBe('Luca owns the live account.');
    expect(updatedPage.revisions).toEqual([
      expect.objectContaining({
        revisionNumber: 2,
        title: 'Growth playbook',
        temporalCoverage: '2025-03/2025-08',
        author: { kind: 'owner', name: 'Renamed Test Owner' },
      }),
      expect.objectContaining({
        revisionNumber: 1,
        title: 'Growth playbook',
        temporalCoverage: '2025-03/2025-08',
        author: { kind: 'owner', name: 'Test Owner' },
      }),
    ]);
    const currentMentionCount = await database<Array<{ count: number }>>`
      select count(*) as "count" from "knowledge_page_entity_mention" mention
      join "knowledge_page" page
        on page."owner_id" = mention."owner_id"
       and page."current_revision_id" = mention."source_revision_id"
      where page."owner_id" = ${OWNER_USER_ID} and page."archived_at" is null
    `;
    expect(Number(currentMentionCount[0]?.count)).toBe(EXPECTED_CURRENT_MENTION_COUNT);
    const savedMentions = await database`
      select revision."revision_number" as "revisionNumber", entity."readable_id" as "entity"
      from "knowledge_page_entity_mention" mention
      join "knowledge_page_revision" revision on revision."id" = mention."source_revision_id"
      join "knowledge_page" page on page."id" = revision."page_id"
      join "entity" entity on entity."id" = mention."target_entity_id"
      where page."owner_id" = ${OWNER_USER_ID} and page."readable_id" = 'growth-playbook'
      order by revision."revision_number", entity."readable_id"
    `;
    expect(savedMentions).toEqual([
      { revisionNumber: 1, entity: 'luca-bianchi' },
      { revisionNumber: 1, entity: 'test-owner' },
      { revisionNumber: 2, entity: 'luca-bianchi' },
    ]);

    const staleUpdateResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/growth-playbook',
        body: {
          expectedRevisionNumber: 1,
          markdown: '# Stale edit\n\nThis edit is based on an old revision.',
        },
      }),
    );
    expect(staleUpdateResponse.status).toBe(StatusMap.Conflict);

    const entityDetailResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities/luca-bianchi' }),
    );
    expect(entityDetailResponse.status).toBe(StatusMap.OK);
    expectNoInternalResourceIds(await entityDetailResponse.clone().json());
    expect(await entityDetailResponse.json()).not.toHaveProperty('pages');

    expect(
      await entitiesRepository.archive({
        change: { clientName: null, message: 'Archived test entity' },
        ownerId: 'someone-else',
        readableId: 'luca-bianchi',
        archivedAt: timestamp,
      }),
    ).toEqual({ state: 'not_found' });
    expect(
      await pagesRepository.archive({
        change: { clientName: null, message: 'Archived test page' },
        ownerId: 'someone-else',
        readableId: 'growth-playbook',
        archivedAt: timestamp,
      }),
    ).toEqual({ state: 'not_found' });

    const selfArchiveResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/entities/test-owner/archive',
      }),
    );
    expect(selfArchiveResponse.status).toBe(StatusMap.Conflict);

    const blockedEntityArchiveResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/entities/luca-bianchi/archive',
      }),
    );
    expect(blockedEntityArchiveResponse.status).toBe(StatusMap.Conflict);
    expectNoInternalResourceIds(await blockedEntityArchiveResponse.clone().json());
    expect(await blockedEntityArchiveResponse.json()).toEqual({
      error: 'Remove or replace every active inbound relationship before archiving this resource.',
      blockers: [
        {
          page: expect.objectContaining({ readableId: 'growth-playbook' }),
          fragment: null,
        },
      ],
    });

    const blockedPageArchiveResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/growth-playbook/archive',
      }),
    );
    expect(blockedPageArchiveResponse.status).toBe(StatusMap.Conflict);
    expectNoInternalResourceIds(await blockedPageArchiveResponse.clone().json());
    expect(await blockedPageArchiveResponse.json()).toEqual({
      error: 'Remove or replace every active inbound relationship before archiving this resource.',
      blockers: [
        {
          page: expect.objectContaining({ readableId: 'operating-rhythm' }),
          fragment: 'feedback-loop',
        },
      ],
    });

    const removeEntityUsageResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/growth-playbook',
        body: {
          expectedRevisionNumber: 2,
          temporalCoverage: '2025-03/..',
          markdown: `# Growth playbook

[Test Owner](context-use://entity/test-owner) owns the live account.

## Feedback loop

Revise the current knowledge instead of appending snapshots. Compare the [alternative](context-use://page/${duplicatePage.readableId}).`,
        },
      }),
    );
    expect(removeEntityUsageResponse.status).toBe(StatusMap.OK);
    expect(
      ((await removeEntityUsageResponse.json()) as { temporalCoverage: string | null })
        .temporalCoverage,
    ).toBe('2025-03/..');

    await database`
      update "entity" set "public_id" = 'c3ad57cc-4fc9-47eb-8eb8-b6eb921b04e7', "published_at" = ${timestamp} where "owner_id" = ${OWNER_USER_ID} and "readable_id" = 'luca-bianchi'
    `;
    const publicEntities = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities?visibility=public' }),
    );
    expect(publicEntities.status).toBe(StatusMap.OK);
    expect(await publicEntities.json()).toMatchObject({
      items: [{ readableId: 'luca-bianchi' }],
      total: 1,
    });
    expect(
      (await app.handle(jsonRequest({ method: 'GET', path: '/entities?visibility=published' })))
        .status,
    ).toBe(StatusMap['Bad Request']);

    const publishedEntityArchive = await app.handle(
      jsonRequest({ method: 'PUT', path: '/entities/luca-bianchi/archive' }),
    );
    expect(publishedEntityArchive.status).toBe(StatusMap.Conflict);
    expect(await publishedEntityArchive.json()).toEqual({
      error: 'Unpublish this resource before archiving it.',
    });
    expect(
      await database<Array<{ archivedAt: string | null; publishedAt: string | null }>>`
      select resource."archived_at" as "archivedAt", resource."published_at" as "publishedAt"
      from "entity" resource
      where resource."owner_id" = ${OWNER_USER_ID} and resource."readable_id" = 'luca-bianchi'
    `,
    ).toEqual([{ archivedAt: null, publishedAt: timestamp }]);
    await database`
      update "entity" set "published_at" = null
      where "owner_id" = ${OWNER_USER_ID} and "public_id" = 'c3ad57cc-4fc9-47eb-8eb8-b6eb921b04e7'
    `;

    const archivedEntityResponse = await app.handle(
      jsonRequest({ method: 'PUT', path: '/entities/luca-bianchi/archive' }),
    );
    expect(archivedEntityResponse.status).toBe(StatusMap['No Content']);
    expect(await archivedEntityResponse.text()).toBe('');

    const repeatedEntityArchiveResponse = await app.handle(
      jsonRequest({ method: 'PUT', path: '/entities/luca-bianchi/archive' }),
    );
    expect(repeatedEntityArchiveResponse.status).toBe(StatusMap['No Content']);

    const activeEntitiesResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/hypermedia/search?resourceTypes=entity&query=luca-bianchi',
      }),
    );
    const activeEntities = (await activeEntitiesResponse.json()) as {
      results: Array<{ entity: { readableId: string } }>;
      totalMatches: number;
    };
    expect(activeEntities.totalMatches).toBe(1);
    expect(activeEntities.results.map(({ entity }) => entity.readableId)).not.toContain(
      'luca-bianchi',
    );
    const archivedEntityDetailResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/entities/luca-bianchi' }),
    );
    expect(archivedEntityDetailResponse.status).toBe(StatusMap['Not Found']);

    const updateWithArchivedMentionResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/growth-playbook',
        body: {
          expectedRevisionNumber: 3,
          markdown: `# Growth playbook

[Luca](context-use://entity/luca-bianchi) still owns the live account.`,
        },
      }),
    );
    expect(updateWithArchivedMentionResponse.status).toBe(StatusMap['Bad Request']);
    expect(await updateWithArchivedMentionResponse.json()).toEqual({
      error: 'Link target not found: entity/luca-bianchi',
    });

    const removePageUsageResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/operating-rhythm',
        body: {
          temporalCoverage: null,
          edits: [
            {
              oldText:
                '[Temporal subject](context-use://entity/temporal-subject) uses the [feedback loop](context-use://page/growth-playbook#feedback-loop)',
              newText: 'Review the feedback system',
            },
          ],
        },
      }),
    );
    expect(removePageUsageResponse.status).toBe(StatusMap.OK);
    const pageWithClearedCoverage = (await removePageUsageResponse.json()) as {
      temporalCoverage: string | null;
      revisions: Array<{ temporalCoverage: string | null }>;
    };
    expect(pageWithClearedCoverage.temporalCoverage).toBeNull();
    expect(
      pageWithClearedCoverage.revisions.map(({ temporalCoverage }) => temporalCoverage),
    ).toEqual([null, '2025~']);

    const pageBeforeArchive = await database<
      Array<{
        currentRevisionId: string;
        storageKey: string;
        outgoingMentions: number;
        outgoingReferences: number;
        revisions: number;
      }>
    >`
      select
        page."current_revision_id" as "currentRevisionId",
        revision."storage_key" as "storageKey",
        (select count(*) from "knowledge_page_entity_mention" mention
          where mention."source_revision_id" = page."current_revision_id") as "outgoingMentions",
        (select count(*) from "knowledge_page_reference" reference
          where reference."source_revision_id" = page."current_revision_id") as "outgoingReferences",
        (select count(*) from "knowledge_page_revision" history
          where history."page_id" = page."id") as "revisions"
      from "knowledge_page" page
      join "knowledge_page_revision" revision on revision."id" = page."current_revision_id"
      where page."owner_id" = ${OWNER_USER_ID} and page."readable_id" = 'growth-playbook'
    `;
    expect(Number(pageBeforeArchive[0]?.outgoingMentions)).toBe(1);
    expect(Number(pageBeforeArchive[0]?.outgoingReferences)).toBe(1);
    expect(Number(pageBeforeArchive[0]?.revisions)).toBe(EXPECTED_GROWTH_REVISION_COUNT);

    await database`
      update "knowledge_page" set "public_id" = 'b52552d9-6bfb-44b2-a5f6-0e947f162aae', "published_at" = ${timestamp}, "published_revision_id" = "current_revision_id" where "owner_id" = ${OWNER_USER_ID} and "readable_id" = 'growth-playbook'
    `;
    const publicPages = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages?visibility=public' }),
    );
    expect(publicPages.status).toBe(StatusMap.OK);
    expect(await publicPages.json()).toMatchObject({
      items: [{ readableId: 'growth-playbook' }],
      total: 1,
    });
    expect(
      (await app.handle(jsonRequest({ method: 'GET', path: '/pages?visibility=published' })))
        .status,
    ).toBe(StatusMap['Bad Request']);

    const publishedPageArchive = await app.handle(
      jsonRequest({ method: 'PUT', path: '/pages/growth-playbook/archive' }),
    );
    expect(publishedPageArchive.status).toBe(StatusMap.Conflict);
    expect(await publishedPageArchive.json()).toEqual({
      error: 'Unpublish this resource before archiving it.',
    });
    expect(
      await database<Array<{ archivedAt: string | null; publishedAt: string | null }>>`
      select resource."archived_at" as "archivedAt", resource."published_at" as "publishedAt"
      from "knowledge_page" resource
      where resource."owner_id" = ${OWNER_USER_ID} and resource."readable_id" = 'growth-playbook'
    `,
    ).toEqual([{ archivedAt: null, publishedAt: timestamp }]);
    await database`
      update "knowledge_page" set "published_at" = null, "published_revision_id" = null
      where "owner_id" = ${OWNER_USER_ID} and "public_id" = 'b52552d9-6bfb-44b2-a5f6-0e947f162aae'
    `;

    const archivedPageResponse = await app.handle(
      jsonRequest({ method: 'PUT', path: '/pages/growth-playbook/archive' }),
    );
    expect(archivedPageResponse.status).toBe(StatusMap['No Content']);
    expect(await archivedPageResponse.text()).toBe('');

    const activePagesResponse = await app.handle(
      jsonRequest({
        method: 'GET',
        path: '/hypermedia/search?resourceTypes=knowledge_page&query=growth-playbook',
      }),
    );
    const activePages = (await activePagesResponse.json()) as {
      results: Array<{ knowledgePage: { readableId: string } }>;
      totalMatches: number;
    };
    expect(activePages.totalMatches).toBe(1);
    expect(activePages.results.map(({ knowledgePage }) => knowledgePage.readableId)).not.toContain(
      'growth-playbook',
    );

    const directlyAddressedArchivedPageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages/growth-playbook' }),
    );
    expect(directlyAddressedArchivedPageResponse.status).toBe(StatusMap['Not Found']);

    const archivedPageState = await database<
      Array<{
        archivedAt: string | null;
        outgoingMentions: number;
        outgoingReferences: number;
        incomingReferences: number;
      }>
    >`
      select page."archived_at" as "archivedAt",
        (select count(*) from "knowledge_page_entity_mention" mention
          where mention."source_revision_id" = page."current_revision_id") as "outgoingMentions",
        (select count(*) from "knowledge_page_reference" outgoing
          where outgoing."source_revision_id" = page."current_revision_id") as "outgoingReferences",
        (select count(*) from "knowledge_page_reference" reference
          where reference."target_page_id" = page."id") as "incomingReferences"
      from "knowledge_page" page
      where page."owner_id" = ${OWNER_USER_ID} and page."readable_id" = 'growth-playbook'
    `;
    expect(archivedPageState[0]?.archivedAt).toBeString();
    expect(Number(archivedPageState[0]?.outgoingMentions)).toBe(
      Number(pageBeforeArchive[0]?.outgoingMentions),
    );
    expect(Number(archivedPageState[0]?.outgoingReferences)).toBe(
      Number(pageBeforeArchive[0]?.outgoingReferences),
    );
    expect(Number(archivedPageState[0]?.incomingReferences)).toBe(1);
    const savedReferences = await database`
      select revision."revision_number" as "revisionNumber", reference."target_fragment" as "fragment"
      from "knowledge_page_reference" reference
      join "knowledge_page_revision" revision on revision."id" = reference."source_revision_id"
      join "knowledge_page" page on page."id" = revision."page_id"
      where page."owner_id" = ${OWNER_USER_ID} and page."readable_id" = 'operating-rhythm'
    `;
    expect(savedReferences).toEqual([{ revisionNumber: 1, fragment: 'feedback-loop' }]);
    expect(await storage.exists(pageBeforeArchive[0]?.storageKey ?? '')).toBe(true);
    expect(await storage.file(pageBeforeArchive[0]?.storageKey ?? '').text()).toContain(
      '[Test Owner](context-use://entity/test-owner)',
    );

    const operatingPageResponse = await app.handle(
      jsonRequest({ method: 'GET', path: '/pages/operating-rhythm' }),
    );
    expect(((await operatingPageResponse.json()) as { references: unknown[] }).references).toEqual(
      [],
    );

    const updateWithArchivedPageReferenceResponse = await app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/pages/operating-rhythm',
        body: {
          expectedRevisionNumber: 2,
          markdown:
            '# Operating rhythm\n\nUse the [feedback loop](context-use://page/growth-playbook) every Friday.',
        },
      }),
    );
    expect(updateWithArchivedPageReferenceResponse.status).toBe(StatusMap['Bad Request']);
    expect(await updateWithArchivedPageReferenceResponse.json()).toEqual({
      error: 'Link target not found: page/growth-playbook',
    });

    expect(
      await pagesRepository.find({ ownerId: 'someone-else', readableId: 'growth-playbook' }),
    ).toBeNull();

    const profileReadResponse = await app.handle(jsonRequest({ method: 'GET', path: '/profile' }));
    expect(profileReadResponse.status).toBe(StatusMap.OK);
    expectNoInternalResourceIds(await profileReadResponse.clone().json());
    expect(
      ((await profileReadResponse.json()) as { selfEntity: { readableId: string } }).selfEntity
        .readableId,
    ).toBe('test-owner');
    // Exercise the HTTP type contract after the knowledge journey so its counts stay independent.
    for (const entityType of [...ENTITY_TYPES, null]) {
      const name = `AAA typed fixture ${entityType ?? 'untyped'}`;
      const created = await app.handle(
        jsonRequest({
          method: 'POST',
          path: '/entities',
          body: { name, description: 'Type contract fixture', entityType },
        }),
      );
      expect(created.status).toBe(StatusMap.Created);
      const body = (await created.json()) as Pick<Entity, 'readableId' | 'entityType'>;
      expect(body.entityType).toBe(entityType);
      const preserved = await app.handle(
        jsonRequest({
          method: 'PATCH',
          path: `/entities/${body.readableId}`,
          body: { name, description: 'Updated type contract fixture' },
        }),
      );
      expect(((await preserved.json()) as Pick<Entity, 'entityType'>).entityType).toBe(entityType);
      const listed = await app.handle(
        jsonRequest({ method: 'GET', path: `/entities?entityType=${entityType ?? 'untyped'}` }),
      );
      expect(
        ((await listed.json()) as { items: Pick<Entity, 'readableId'>[] }).items.some(
          (item: { readableId: string }) => item.readableId === body.readableId,
        ),
      ).toBe(true);
      const searched = await app.handle(
        jsonRequest({
          method: 'GET',
          path: `/hypermedia/search?query=fixture&entityType=${entityType ?? 'untyped'}`,
        }),
      );
      expect(((await searched.json()) as { results: unknown[] }).results).toContainEqual(
        expect.objectContaining({
          entity: expect.objectContaining({ readableId: body.readableId, entityType }),
        }),
      );
      const cleared = await app.handle(
        jsonRequest({
          method: 'PATCH',
          path: `/entities/${body.readableId}`,
          body: { name, description: 'Updated type contract fixture', entityType: null },
        }),
      );
      expect(((await cleared.json()) as Pick<Entity, 'entityType'>).entityType).toBeNull();
    }
    for (const entityType of ['event', 'company', 'all', 'untyped', ['person', 'location']]) {
      const rejected = await app.handle(
        jsonRequest({
          method: 'POST',
          path: '/entities',
          body: { name: 'Invalid type', description: 'Invalid type fixture', entityType },
        }),
      );
      expect(rejected.status).toBe(StatusMap['Bad Request']);
    }
    const historyResponse = await app.handle(new Request('http://localhost/api/history?limit=1'));
    expect(historyResponse.status).toBe(StatusMap.OK);
    const historyPage = await historyResponse.json();
    expect(historyPage.items).toHaveLength(1);
    expect(historyPage.items[0].message.length).toBeGreaterThan(0);
    expect(historyPage.nextCursor).toBeTypeOf('string');
    const olderHistory = await app.handle(
      new Request(
        `http://localhost/api/history?limit=1&cursor=${encodeURIComponent(historyPage.nextCursor)}`,
      ),
    );
    expect(olderHistory.status).toBe(StatusMap.OK);
    expect((await olderHistory.json()).items[0].sequence).toBeLessThan(
      historyPage.items[0].sequence,
    );
    const pageHistoryResponse = await app.handle(
      new Request('http://localhost/api/history?resourceType=page&limit=1'),
    );
    expect(pageHistoryResponse.status).toBe(StatusMap.OK);
    const pageHistory = await pageHistoryResponse.json();
    expect(pageHistory.items).toHaveLength(1);
    expect(pageHistory.items[0].resourceType).toBe('page');
    const olderPageHistory = await app.handle(
      new Request(
        `http://localhost/api/history?resourceType=page&limit=1&cursor=${encodeURIComponent(pageHistory.nextCursor)}`,
      ),
    );
    expect(olderPageHistory.status).toBe(StatusMap.OK);
    const olderPage = (await olderPageHistory.json()).items[0];
    expect(olderPage.resourceType).toBe('page');
    expect(olderPage.sequence).toBeLessThan(pageHistory.items[0].sequence);
  } finally {
    await fixture[Symbol.asyncDispose]();
  }
});

test('hypermedia search ranks matching collections and counts each once before limiting', async () => {
  await using fixture = await knowledgeApp();
  for (const [title, description] of [
    ['Archive', 'Finished projects'],
    ['New project', 'Project proposals'],
    ['Project plans', 'Schedules and milestones'],
    ['Staff', 'Employees'],
  ] as const) {
    await fixture.collectionsService.create({
      ownerId: OWNER_USER_ID,
      title,
      description,
      change: { clientName: null, message: 'Organize projects' },
    });
  }
  const response = await fixture.app.handle(
    jsonRequest({
      method: 'GET',
      path: '/hypermedia/search?resourceTypes=collection&query=PROj&limit=1',
    }),
  );
  expect(await response.json()).toMatchObject({
    results: [
      {
        resourceType: 'collection',
        address: 'context-use://collection/new-project',
        collection: { title: 'New project', description: 'Project proposals' },
      },
    ],
    totalMatches: 3,
    truncated: true,
  });
});

test('reordering columns preserves the latest field definitions and rejects stale or partial orders', async () => {
  await using fixture = await knowledgeApp();
  const path = '/collections/projects';
  const update = (body: unknown) => fixture.app.handle(jsonRequest({ method: 'PUT', path, body }));
  const due = { key: 'due', type: 'date', title: 'Deadline' } as const;
  const stage = { key: 'stage', type: 'category' as const, title: 'Stage', options: ['Open'] };
  await fixture.collectionsService.create({
    ownerId: OWNER_USER_ID,
    title: 'Projects',
    description: 'Active projects',
    properties: [due, stage],
    change: { clientName: null, message: 'Track projects' },
  });
  const updated = { ...stage, title: 'Status', options: ['Open', 'Done'] };
  await update({ properties: [due, updated] });
  const propertyOrder = ['stage', 'due'];
  const saved = await update({ propertyOrder });
  expect(saved.status).toBe(StatusMap.OK);
  expect(await saved.json()).toMatchObject({ properties: [updated, due] });
  for (const body of [
    { propertyOrder: ['due'] },
    { propertyOrder: ['due', 'due'] },
    { propertyOrder: ['due', 'removed'] },
    { propertyOrder, properties: [due, stage] },
  ]) {
    expect((await update(body)).status).toBe(StatusMap.Conflict);
  }
  const read = await fixture.app.handle(jsonRequest({ method: 'GET', path }));
  expect(await read.json()).toMatchObject({
    description: 'Active projects',
    properties: [updated, due],
  });
});

test('new collections require a brief description and description edits change search results', async () => {
  await using fixture = await knowledgeApp();
  const create = (description?: string) =>
    fixture.app.handle(
      jsonRequest({
        method: 'POST',
        path: '/collections',
        body: { title: 'Work', description },
      }),
    );
  for (const invalid of [undefined, '   ', 'x'.repeat(MAX_DESCRIPTION + 1)]) {
    expect((await create(invalid)).status).toBe(StatusMap['Bad Request']);
  }
  const created = await create('  Design briefs  ');
  expect(await created.json()).toMatchObject({ description: 'Design briefs' });
  const update = () =>
    fixture.app.handle(
      jsonRequest({
        method: 'PUT',
        path: '/collections/work',
        body: { description: 'Client contracts' },
      }),
    );
  expect(await (await update()).json()).toMatchObject({
    title: 'Work',
    description: 'Client contracts',
  });
  await update();
  const search = async (term: string) => {
    const response = await fixture.app.handle(
      jsonRequest({ method: 'GET', path: `/hypermedia/search?query=${term}` }),
    );
    return response.json();
  };
  expect(await search('briefs')).toMatchObject({ totalMatches: 0 });
  expect(await search('contracts')).toMatchObject({
    results: [{ collection: { title: 'Work' } }],
    totalMatches: 1,
  });
  const history = await fixture.app.handle(
    jsonRequest({ method: 'GET', path: '/history?resourceType=collection' }),
  );
  expect((await history.json()).items).toMatchObject([
    { action: 'updated', details: ['Description updated'] },
    { action: 'created' },
  ]);
});

test('HTTP collections expose ordered schemas and member values through query, preview and detail', async () => {
  await using fixture = await knowledgeApp();
  const { app } = fixture;
  const request = (input: Parameters<typeof jsonRequest>[0]) => app.handle(jsonRequest(input));
  const properties = [
    { key: 'due', type: 'date', title: 'Deadline' },
    { key: 'window', type: 'pageInterval', title: 'Launch window' },
    { key: 'notes', type: 'text', title: 'Notes' },
  ];
  const description = 'Planned launches';
  const created = await request({
    method: 'POST',
    path: '/collections',
    body: { title: 'Projects', description, properties },
  });
  expect(created.status).toBe(StatusMap.Created);
  expect(await created.json()).toEqual({
    readableId: 'projects',
    title: 'Projects',
    description,
    properties,
  });
  const duplicate = await request({
    method: 'PUT',
    path: '/collections/projects',
    body: { properties: properties.concat(properties) },
  });
  expect(duplicate.status).toBe(StatusMap['Bad Request']);
  const secondInterval = await request({
    method: 'PUT',
    path: '/collections/projects',
    body: { properties: [...properties, { key: 'when', type: 'pageInterval', title: 'When' }] },
  });
  expect(secondInterval.status).toBe(StatusMap['Bad Request']);
  const temporalCoverage = '2026-12/2027-02';
  await request({
    method: 'POST',
    path: '/pages',
    body: { markdown: '# Launch\n\nA plan.', temporalCoverage },
  });
  const collections = { projects: { due: '2027-02-01' } };
  const saved = await request({ method: 'PUT', path: '/pages/launch', body: { collections } });
  expect(saved.status).toBe(StatusMap.OK);
  for (const path of ['/pages/launch', '/pages/launch/preview']) {
    const response = await request({ method: 'GET', path });
    expect(await response.json()).toMatchObject({
      collections,
      collectionDefinitions: [{ description, properties }],
      revisionNumber: 1,
    });
  }
  const result = await request({
    method: 'POST',
    path: '/collections/projects/query',
    body: { filters: [{ property: 'due', operator: 'before', value: '2027-03-01' }] },
  });
  expect(await result.json()).toEqual({
    items: [
      {
        resourceType: 'page',
        title: 'Launch',
        readableId: 'launch',
        properties: { ...collections.projects, window: temporalCoverage },
      },
    ],
    total: 1,
    nextOffset: null,
  });
  await request({
    method: 'POST',
    path: '/entities',
    body: { name: 'Ada', description: 'Lead', entityType: 'person' },
  });
  const assignment = { projects: { notes: 'Project lead' } };
  await fixture.collectionsService.updateMember({
    ownerId: OWNER_USER_ID,
    change: { clientName: null, message: 'Assign project lead' },
    resourceType: 'entity',
    readableId: 'ada',
    collections: assignment,
  });
  for (const path of ['/entities/ada', '/entities/ada/preview']) {
    const response = await request({ method: 'GET', path });
    expect(await response.json()).toMatchObject({
      name: 'Ada',
      collections: assignment,
      collectionDefinitions: [{ readableId: 'projects', properties }],
    });
  }
  const people = async () => {
    const response = await request({
      method: 'POST',
      path: '/collections/projects/query',
      body: { resourceTypes: ['entity'] },
    });
    return response.json();
  };
  const ada = {
    resourceType: 'entity',
    title: 'Ada',
    readableId: 'ada',
    properties: assignment.projects,
  };
  expect(await people()).toEqual({ items: [ada], total: 1, nextOffset: null });
  await fixture.database`
    insert into asset(id,owner_id,readable_id,name,media_type,size_bytes,content_hash,storage_key,created_at,updated_at)
    values ('portrait-id',${OWNER_USER_ID},'portrait','Portrait','image/png',1,
      ${new Bun.CryptoHasher('sha256').update('a').digest('hex')},'portrait-key',${fixture.timestamp},${fixture.timestamp})
  `;
  const assigned = await request({
    method: 'PUT',
    path: '/entities/ada/image',
    body: { assetReadableId: 'portrait' },
  });
  expect(assigned.status).toBe(StatusMap.OK);
  expect(await people()).toEqual({
    items: [{ ...ada, image: { readableId: 'portrait' } }],
    total: 1,
    nextOffset: null,
  });
  await fixture.database`update asset set archived_at = ${fixture.timestamp} where id = 'portrait-id'`;
  expect(await people()).toEqual({ items: [ada], total: 1, nextOffset: null });
  const list = await request({ method: 'GET', path: '/collections?limit=1' });
  expect(await list.json()).toMatchObject({ items: [{ memberCount: 2 }], nextOffset: null });
  await request({
    method: 'POST',
    path: '/collections',
    body: { title: 'Archived projects', description: 'Past launches' },
  });
  const filtered = await request({
    method: 'GET',
    path: '/collections?memberType=entity&limit=1',
  });
  expect(await filtered.json()).toMatchObject({
    items: [{ readableId: 'projects', memberCount: 2 }],
    total: 1,
    nextOffset: null,
  });
  const noAssets = await request({ method: 'GET', path: '/collections?memberType=asset' });
  expect(await noAssets.json()).toEqual({ items: [], total: 0, nextOffset: null });
});
