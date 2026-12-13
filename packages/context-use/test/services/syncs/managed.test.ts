import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProviderApi } from '@context-use/open-sync';
import { SourceHttpError } from '@context-use/open-sync/definition';
import { createSyncRuntime } from '@context-use/open-sync/engine';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { SyncCatalog } from '#backend/services/syncs/catalog.ts';
import { ManagedSyncsService } from '#backend/services/syncs/managed.ts';
import { githubPullRequests } from '#backend/services/syncs/sources/github/pull-requests/definition.ts';
import { syncProviders } from '#backend/services/syncs/sources/index.ts';

function unexpected(): never {
  throw new Error('Unexpected provider call');
}

test('managed connection is owner-scoped, starts once, and exposes pause/resume without engine identifiers', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'context-use-managed-sync-'));
  let providerError: Error | undefined;
  let connectionStatus = 'active';
  const runtime = createSyncRuntime({
    databasePath: join(directory, 'sync.db'),
    definitions: [githubPullRequests],
    destinationTypes: {
      'local-records': {
        configSchema: { type: 'object' },
        deliver: () => Promise.resolve({ status: 'accepted' }),
      },
    },
    connector: {
      bind: () =>
        Promise.resolve({
          get: unexpected,
          post: () =>
            providerError
              ? Promise.reject(providerError)
              : Promise.resolve({
                  status: 200,
                  headers: {},
                  body: {
                    data: {
                      viewer: {
                        id: 'octocat',
                        pullRequests: { edges: [], pageInfo: { hasNextPage: false } },
                      },
                    },
                  },
                }),
          action: unexpected,
        }),
    },
  });
  let connected = false;
  let configured = false;
  const authorizations: Parameters<ProviderApi['start']>[0][] = [];
  let authorizationError: Error | undefined;
  const accounts = [{ id: 'connection', service: 'github', account: 'octocat' }];
  const connections = () => (connected ? accounts : []);
  const providers: ProviderApi = {
    credentials: unexpected,
    connections: () => Promise.resolve(connections()),
    status: () =>
      Promise.resolve({
        provider: {
          service: 'github',
          displayName: 'GitHub',
          iconUrl: null,
          categories: [],
          scenario: '',
          authTypes: ['oauth2'],
        },
        setup: {
          service: 'github',
          auth: [],
          oauthClient: {
            configured,
            customClientAvailable: false,
            expectedRedirectUri: 'https://host/api/open-sync/oauth/callback',
            missingFields: [],
          },
        },
        connections: connections().map((connection) => ({
          ...connection,
          status: connectionStatus,
          authType: 'oauth2' as const,
        })),
      }),
    configure: ({ actorId, ownerId, values }) => {
      expect(actorId).toBe(OWNER_USER_ID);
      expect(ownerId).toBe(OWNER_USER_ID);
      expect(values).toEqual({ clientId: 'client', clientSecret: 'secret' });
      configured = true;
      return Promise.resolve({ configured: true });
    },
    start: (input) => {
      authorizations.push(input);
      return authorizationError
        ? Promise.reject(authorizationError)
        : Promise.resolve({ authorizationUrl: 'https://github.com/login/oauth/authorize' });
    },
    connection: unexpected,
    catalog: unexpected,
  };
  const service = new ManagedSyncsService({
    catalog: new SyncCatalog(syncProviders),
    sync: { api: runtime.api, providers },
  });
  const actor = { actorId: OWNER_USER_ID, providerId: 'github' };
  const callback = { ...actor, connectionId: 'connection' };
  try {
    await expect(service.list({ actorId: 'other' })).rejects.toThrow('Forbidden');
    expect((await service.list(actor))[0]?.syncs[0]?.state).toBe('setup-required');
    await expect(service.connect(actor)).rejects.toThrow('Set up');
    await expect(service.reauthorize({ ...actor, actorId: 'other' })).rejects.toThrow('Forbidden');
    await expect(service.reauthorize(actor)).rejects.toThrow('Connect your account first.');
    expect(authorizations).toEqual([]);
    await expect(
      service.configureApp({
        actorId: 'other',
        providerId: 'github',
        clientId: 'client',
        clientSecret: 'secret',
      }),
    ).rejects.toThrow('Forbidden');
    expect(configured).toBe(false);
    await service.configureApp({ ...actor, clientId: 'client', clientSecret: 'secret' });
    expect((await service.list(actor))[0]?.syncs[0]?.state).toBe('disconnected');
    expect((await service.list(actor))[0]?.account.name).toBeNull();
    expect((await service.connect(actor)).authorizationUrl).toContain('github.com');
    expect(runtime.api.syncs({ ...actor, ownerId: OWNER_USER_ID })).toHaveLength(0);
    // Recover when credentials were saved but sync creation was interrupted.
    connected = true;
    const interrupted = (await service.list(actor))[0]!;
    expect(interrupted.syncs[0]?.state).toBe('disconnected');
    expect(interrupted.account.name).toBe('octocat');
    const attempts = await Promise.allSettled([service.connect(actor), service.connect(actor)]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(2);
    const scope = { ...actor, ownerId: OWNER_USER_ID };
    expect(runtime.api.syncs(scope)).toHaveLength(1);
    const syncBeforeEdit = runtime.api.syncs(scope)[0];
    // Account order must not change which connection the owner sees and reauthorizes.
    accounts.unshift({ id: 'other-connection', service: 'github', account: 'other' });
    await service.configureApp({ ...actor, clientId: 'client', clientSecret: 'secret' });
    expect(runtime.api.syncs(scope)[0]).toEqual(syncBeforeEdit);
    expect((await service.list(actor))[0]?.account.name).toBe('octocat');
    await service.completeConnection(callback);
    expect(runtime.api.syncs(scope)).toHaveLength(1);
    await service.update({ ...actor, key: githubPullRequests.definition.id, action: 'pause' });
    await service.completeConnection(callback);
    expect((await service.list(actor))[0]?.account.status).toBe('connected');
    connectionStatus = 'reauth_required';
    expect((await service.list(actor))[0]?.account.status).toBe('reauthorization-required');
    connectionStatus = 'unknown';
    expect((await service.list(actor))[0]?.account.status).toBe('error');
    connectionStatus = 'active';
    expect((await service.list(actor))[0]?.syncs[0]).toMatchObject({
      state: 'paused',
      message: 'Automatic syncing is paused. Your records are kept.',
    });
    for (const action of ['run', 'resync'] as const) {
      await expect(
        service.update({ ...actor, key: githubPullRequests.definition.id, action }),
      ).rejects.toThrow('Resume');
    }
    await expect(
      service.update({ actorId: 'other', key: githubPullRequests.definition.id, action: 'resync' }),
    ).rejects.toThrow('Forbidden');
    expect(runtime.api.syncs(scope)).toHaveLength(1);
    expect(runtime.api.syncs(scope)[0]?.id).toBe(syncBeforeEdit?.id);
    await service.update({ ...actor, key: githubPullRequests.definition.id, action: 'resume' });
    const summary = (await service.list(actor))[0]!;
    expect(summary.account.name).toBe('octocat');
    expect(summary.syncs[0]?.state).toBe('syncing');
    expect(summary.syncs[0]?.lastSyncedAt).toBeNull();
    expect(JSON.stringify(summary)).not.toContain('sync_');
    expect(JSON.stringify(summary)).not.toContain('secret');
    await runtime.tick();
    const completed = runtime.api.polls({ ...scope, id: syncBeforeEdit!.id }).polls[0]!;
    const lastSuccess = new Date(completed.completedAt!).toISOString();
    expect((await service.list(actor))[0]?.syncs[0]?.lastSyncedAt).toBe(lastSuccess);
    providerError = new Error('Unavailable');
    await service.update({ ...actor, key: githubPullRequests.definition.id, action: 'run' });
    await runtime.tick();
    const failed = (await service.list(actor))[0]!;
    expect(failed.account.status).toBe('connected');
    expect(failed.syncs[0]?.state).toBe('error');
    expect(failed.oauthApp?.configured).toBe(true);
    expect(failed.account.name).toBe('octocat');
    expect(failed.syncs[0]?.message).toBe(
      'This sync could not finish. Automatic retries continue.',
    );
    // Interrupt enough attempts to move the most recent success beyond the first history page.
    const historyPageSize = 20;
    for (let attempt = 0; attempt < historyPageSize; attempt++) {
      await service.update({ ...actor, key: githubPullRequests.definition.id, action: 'resync' });
      await runtime.tick();
    }
    providerError = Object.assign(new SourceHttpError({ status: 400 }), {
      code: 'connector_request_failed',
    });
    await service.update({ ...actor, key: githubPullRequests.definition.id, action: 'run' });
    await runtime.tick();
    const rejected = (await service.list(actor))[0]!;
    expect(rejected.account.status).toBe('error');
    expect(rejected.syncs[0]).toMatchObject({ state: 'paused', lastSyncedAt: lastSuccess });
    providerError = Object.assign(new SourceHttpError({ status: 503 }), {
      code: 'connector_request_failed',
    });
    await service.completeConnection(callback);
    await runtime.tick();
    expect(runtime.api.syncs(scope)[0]).toMatchObject({ enabled: true, status: 'retrying' });
    providerError = new SourceHttpError({ status: 401 });
    await service.completeConnection(callback);
    expect((await service.list(actor))[0]?.syncs[0]?.state).toBe('syncing');
    await runtime.tick();
    expect((await service.list(actor))[0]?.account.status).toBe('reauthorization-required');
    expect((await service.list(actor))[0]?.syncs[0]).toMatchObject({
      state: 'paused',
      message: 'Syncing paused after a provider error. Check your account access before resuming.',
    });
    const pausedSyncs = runtime.api.syncs(scope);
    await expect(service.reauthorize({ ...actor, providerId: 'youtube' })).rejects.toThrow(
      'Connect your account first.',
    );
    expect(await service.reauthorize(actor)).toEqual({
      authorizationUrl: 'https://github.com/login/oauth/authorize',
    });
    expect(authorizations.at(-1)).toEqual({
      actorId: OWNER_USER_ID,
      ownerId: OWNER_USER_ID,
      service: 'github',
      connectionId: 'connection',
      authorizationOptionIds: ['read:user', 'repo'],
    });
    await service.completeConnection({ ...actor, connectionId: 'other-connection' });
    expect(runtime.api.syncs(scope)).toEqual(pausedSyncs);
    authorizationError = new Error('Authorization unavailable');
    await expect(service.reauthorize(actor)).rejects.toThrow('Authorization unavailable');
    expect(runtime.api.syncs(scope)).toEqual(pausedSyncs);
    providerError = undefined;
    await service.completeConnection(callback);
    expect((await service.list(actor))[0]?.syncs[0]).toMatchObject({
      state: 'syncing',
      lastSyncedAt: lastSuccess,
    });
    await runtime.tick();
    expect((await service.list(actor))[0]?.account.status).toBe('connected');
    await service.completeConnection(callback);
    expect((await service.list(actor))[0]?.syncs[0]?.state).toBe('ready');
    await expect(service.update({ ...actor, key: 'missing', action: 'pause' })).rejects.toThrow(
      'Sync not found.',
    );
  } finally {
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
});
