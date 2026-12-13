import type { OpenSyncRuntime } from '@context-use/open-sync';
import type { ConnectionRef } from '@context-use/open-sync/definition';
import { OWNER_USER_ID } from '#backend/lib/auth/owner-registration.ts';
import { BadRequestError, ForbiddenError, NotFoundError } from '#backend/lib/errors.ts';
import type {
  ManagedSyncAction,
  ManagedSyncState,
  ManagedSyncSummary,
  SyncProviderSummary,
} from '#backend/models/syncs/managed.ts';
import { LOCAL_RECORD_DESTINATION } from '#backend/models/syncs/managed.ts';
import type { ContextSync, SyncCatalog, SyncProvider } from './catalog.ts';

const HEALTHY_STATES = new Set([
  'ready',
  'running',
  'waiting_for_capacity',
  'succeeded',
  'disabled',
]);
type Scope = { actorId: string; ownerId: string };
type Queue = { blocked: string[]; pending: number };
type ConfiguredSync = ReturnType<OpenSyncRuntime['api']['syncs']>[number];
type ProviderConnection = Awaited<
  ReturnType<OpenSyncRuntime['providers']['status']>
>['connections'][number];

function boundConnection<T extends { id: string }>({
  connections,
  syncs,
}: {
  connections: T[];
  syncs: ConfiguredSync[];
}) {
  return (
    connections.find((item) => syncs.some((sync) => sync.connection?.id === item.id)) ??
    connections[0]
  );
}

function accessIssue({ errorCode }: ConfiguredSync) {
  if (errorCode === 'source_http_401') {
    return 'reauthorization-required';
  }
  // A rejected request can indicate an expired credential or another provider failure.
  if (
    errorCode === 'connector_request_failed' ||
    errorCode === 'connection_unavailable' ||
    errorCode === 'source_http_403'
  ) {
    return 'error';
  }
}

function accountStatus({
  connection,
  syncs,
}: {
  connection: ProviderConnection | undefined;
  syncs: ConfiguredSync[];
}): SyncProviderSummary['account']['status'] {
  if (!connection) {
    return 'disconnected';
  }
  const issues = syncs
    .filter((sync) => !sync.enabled && sync.connection?.id === connection.id)
    .map(accessIssue);
  if (connection.status === 'reauth_required' || issues.includes('reauthorization-required')) {
    return 'reauthorization-required';
  }
  if (connection.status !== 'active' || issues.includes('error')) {
    return 'error';
  }
  return 'connected';
}

function requiresReprocessing({
  sync,
  configuredSync,
}: {
  sync: ContextSync;
  configuredSync: ConfiguredSync;
}) {
  return (
    !configuredSync.enabled &&
    !!sync.invalidCheckpointCode &&
    configuredSync.errorCode === sync.invalidCheckpointCode
  );
}

function managedState(input: {
  configured: boolean;
  connected: boolean;
  connectionActive: boolean;
  configuredSync: ConfiguredSync | undefined;
  queue: Queue;
  sync: ContextSync;
}): { state: ManagedSyncState; message: string } {
  if (!input.configured) {
    return { state: 'setup-required', message: 'Set up your OAuth app to get started.' };
  }
  if (!input.connected || !input.configuredSync) {
    return { state: 'disconnected', message: 'Connect your account to start syncing.' };
  }
  if (requiresReprocessing({ sync: input.sync, configuredSync: input.configuredSync })) {
    return {
      state: 'reprocess-required',
      message: 'The saved sync position is no longer valid. Reprocess history to resume syncing.',
    };
  }
  if (!input.configuredSync.enabled) {
    return {
      state: 'paused',
      message: input.configuredSync.errorCode
        ? (input.sync.errorMessages?.[input.configuredSync.errorCode] ??
          'Syncing paused after a provider error. Check your account access before resuming.')
        : 'Automatic syncing is paused. Your records are kept.',
    };
  }
  if (input.queue.blocked.length) {
    return {
      state: 'error',
      message: 'Some records could not be saved. Try syncing again.',
    };
  }
  if (!input.connectionActive || !HEALTHY_STATES.has(input.configuredSync.status)) {
    return { state: 'error', message: 'This sync could not finish. Automatic retries continue.' };
  }
  if (input.queue.pending) {
    return { state: 'syncing', message: 'Saving records…' };
  }
  if (['ready', 'running', 'waiting_for_capacity'].includes(input.configuredSync.status)) {
    return { state: 'syncing', message: 'Checking for changes…' };
  }
  return { state: 'ready', message: 'Up to date. New changes are checked automatically.' };
}

export class ManagedSyncsService {
  private pending: Promise<unknown> = Promise.resolve();
  constructor(
    private readonly input: {
      sync: Pick<OpenSyncRuntime, 'api' | 'providers'>;
      catalog: SyncCatalog;
    },
  ) {}

  private scope(actorId: string): Scope {
    if (actorId !== OWNER_USER_ID) {
      throw new ForbiddenError();
    }
    return { actorId, ownerId: actorId };
  }
  private configuredSync(input: { scope: Scope; sync: ContextSync }) {
    return this.input.sync.api
      .syncs(input.scope)
      .find((item) => item.definition === input.sync.registration.definition.id);
  }
  private serial<T>(action: () => Promise<T>): Promise<T> {
    const next = this.pending.then(action, action);
    this.pending = next.catch(() => {});
    return next;
  }
  private queue(input: Scope & { syncId: string }): Queue {
    const queue: Queue = { blocked: [], pending: 0 };
    let before: number | undefined;
    while (true) {
      const page = this.input.sync.api.deliveries({ ...input, before });
      for (const item of page.deliveries) {
        if (item.state === 'blocked') {
          queue.blocked.push(item.id);
        } else {
          queue.pending += item.recordCount;
        }
      }
      if (page.nextCursor === null) {
        return queue;
      }
      before = page.nextCursor;
    }
  }
  private lastSyncedAt(input: Scope & { id: string }): string | null {
    let before: number | undefined;
    while (true) {
      const { polls, nextCursor } = this.input.sync.api.polls({ ...input, before });
      const success = polls.find((poll) => poll.state === 'succeeded' && poll.completedAt !== null);
      if (success?.completedAt != null) {
        return new Date(success.completedAt).toISOString();
      }
      if (nextCursor === null) {
        return null;
      }
      before = nextCursor;
    }
  }
  async list(input: { actorId: string }): Promise<SyncProviderSummary[]> {
    const scope = this.scope(input.actorId);
    const configuredSyncs = this.input.sync.api.syncs(scope);
    return await Promise.all(
      this.input.catalog.providers.map(async (provider) => {
        const status = await this.input.sync.providers.status({ ...scope, service: provider.id });
        const oauth = status.setup.oauthClient;
        if (provider.oauth && !oauth) {
          throw new BadRequestError('OAuth app setup is unavailable.');
        }
        const connections = status.connections.filter(
          (connection) => provider.oauth || connection.authType === 'api_key',
        );
        const connection = boundConnection({ connections, syncs: configuredSyncs });
        const syncs = provider.syncs.map((sync): ManagedSyncSummary => {
          const configuredSync = configuredSyncs.find(
            (item) => item.definition === sync.registration.definition.id,
          );
          const bound = connections.find((item) => item.id === configuredSync?.connection?.id);
          return {
            key: sync.registration.definition.id,
            name: sync.name,
            description: sync.description,
            provider: provider.id,
            kinds: Object.keys(sync.registration.definition.kinds),
            ...managedState({
              sync,
              configured:
                !provider.oauth ||
                oauth?.configured === true ||
                oauth?.automaticRegistration === true,
              connected: Boolean(bound),
              connectionActive: bound?.status === 'active',
              configuredSync,
              queue: configuredSync
                ? this.queue({ ...scope, syncId: configuredSync.id })
                : { blocked: [], pending: 0 },
            }),
            lastSyncedAt: configuredSync
              ? this.lastSyncedAt({ ...scope, id: configuredSync.id })
              : null,
          };
        });
        return {
          id: provider.id,
          name: provider.name,
          description: provider.description,
          apiKeySetupUrl: provider.apiKeySetupUrl ?? null,
          oauthApp:
            provider.oauth && oauth
              ? {
                  configured: oauth.configured,
                  automaticRegistration: oauth.automaticRegistration === true,
                  callbackUrl: oauth.expectedRedirectUri,
                  createAppUrl: provider.oauth.createAppUrl,
                }
              : null,
          account: {
            name: connection?.account ?? null,
            status: accountStatus({ connection, syncs: configuredSyncs }),
          },
          syncs,
        };
      }),
    );
  }
  async configureApp(input: {
    actorId: string;
    providerId: string;
    clientId: string;
    clientSecret: string;
  }) {
    const scope = this.scope(input.actorId);
    const provider = this.input.catalog.provider(input.providerId);
    if (!provider.oauth?.createAppUrl) {
      throw new BadRequestError('This provider does not use manual OAuth app setup.');
    }
    await this.serial(async () => {
      try {
        await this.input.sync.providers.configure({
          ...scope,
          service: provider.id,
          values: { clientId: input.clientId, clientSecret: input.clientSecret },
          requestedScopes: provider.oauth?.requestedScopes,
        });
      } catch {
        throw new BadRequestError(
          'Could not save your OAuth app. Check the credentials and try again.',
        );
      }
    });
  }
  async connect(input: {
    actorId: string;
    providerId: string;
  }): Promise<{ authorizationUrl: string | null }> {
    const scope = this.scope(input.actorId);
    const provider = this.input.catalog.provider(input.providerId);
    if (!provider.oauth) {
      throw new BadRequestError('Save your API key to connect this provider.');
    }
    return await this.serial(async () => {
      const connection = (await this.input.sync.providers.connections(scope)).find(
        (item) => item.service === provider.id,
      );
      if (connection) {
        await this.provisionSyncs({ scope, provider, connection });
        return { authorizationUrl: null };
      }
      const status = await this.input.sync.providers.status({ ...scope, service: provider.id });
      if (
        !status.setup.oauthClient?.configured &&
        !status.setup.oauthClient?.automaticRegistration
      ) {
        throw new BadRequestError('Set up your OAuth app first.');
      }
      return await this.input.sync.providers.start({
        ...scope,
        service: provider.id,
        authorizationOptionIds: provider.oauth?.authorizationOptionIds,
      });
    });
  }
  async reauthorize(input: { actorId: string; providerId: string }) {
    const scope = this.scope(input.actorId);
    const provider = this.input.catalog.provider(input.providerId);
    if (!provider.oauth) {
      throw new BadRequestError('Save a new API key to reauthorize this provider.');
    }
    return await this.serial(async () => {
      const connection = boundConnection({
        connections: (await this.input.sync.providers.connections(scope)).filter(
          (item) => item.service === provider.id,
        ),
        syncs: this.input.sync.api.syncs(scope),
      });
      if (!connection) {
        throw new NotFoundError('Connect your account first.');
      }
      return await this.input.sync.providers.start({
        ...scope,
        service: provider.id,
        connectionId: connection.id,
        authorizationOptionIds: provider.oauth?.authorizationOptionIds,
      });
    });
  }
  async configureApiKey(input: { actorId: string; providerId: string; apiKey: string }) {
    const scope = this.scope(input.actorId);
    const provider = this.input.catalog.provider(input.providerId);
    if (!provider.apiKeySetupUrl) {
      throw new BadRequestError('This provider does not use API keys.');
    }
    await this.serial(async () => {
      const status = await this.input.sync.providers.status({ ...scope, service: provider.id });
      const connection = boundConnection({
        connections: status.connections.filter((item) => item.authType === 'api_key'),
        syncs: this.input.sync.api.syncs(scope),
      });
      // Validate and save through the provider owner before touching the running sync.
      try {
        await this.input.sync.providers.credentials({
          ...scope,
          service: provider.id,
          authType: 'api_key',
          connectionId: connection?.id,
          values: { apiKey: input.apiKey },
        });
      } catch {
        throw new BadRequestError('Could not save your API key. Check its access and try again.');
      }
      const updated = await this.input.sync.providers.status({ ...scope, service: provider.id });
      const replacement = updated.connections.find(
        (item) => item.authType === 'api_key' && (!connection || item.id === connection.id),
      );
      if (!replacement) {
        throw new BadRequestError('API key connection is unavailable. Try saving it again.');
      }
      const keyConnection = { id: replacement.id, service: provider.id };
      const existing = await this.provisionSyncs({ scope, provider, connection: keyConnection });
      for (const { sync, configuredSync } of existing) {
        if (configuredSync.connection?.id === keyConnection.id && !configuredSync.enabled) {
          await this.retryAfterAuthorization({ scope, sync, configuredSync });
          continue;
        }
        const resource = { ...scope, id: configuredSync.id };
        await this.input.sync.api.setEnabled({ ...resource, enabled: false });
        await this.input.sync.api.connectSync({ ...resource, connection: keyConnection });
        if (configuredSync.enabled) {
          await this.input.sync.api.setEnabled({ ...resource, enabled: true });
        }
      }
    });
  }
  private async provisionSyncs(input: {
    scope: Scope;
    provider: SyncProvider;
    connection: ConnectionRef;
  }) {
    const { scope, provider, connection } = input;
    const existing = [];
    for (const sync of provider.syncs) {
      const configuredSync = this.configuredSync({ scope, sync });
      if (configuredSync) {
        existing.push({ sync, configuredSync });
        continue;
      }
      await this.input.sync.api.createSync({
        ...scope,
        definition: sync.registration.definition.id,
        connection,
        config: {},
        destination: { type: LOCAL_RECORD_DESTINATION, input: {} },
      });
    }
    return existing;
  }
  async completeConnection(input: { actorId: string; providerId: string; connectionId: string }) {
    const scope = this.scope(input.actorId);
    const provider = this.input.catalog.provider(input.providerId);
    await this.serial(async () => {
      const connection = (await this.input.sync.providers.connections(scope)).find(
        (item) => item.service === provider.id && item.id === input.connectionId,
      );
      if (!connection) {
        throw new BadRequestError('Connect your account first.');
      }
      const existing = await this.provisionSyncs({ scope, provider, connection });
      for (const { sync, configuredSync } of existing) {
        if (configuredSync.connection?.id === connection.id) {
          await this.retryAfterAuthorization({ scope, sync, configuredSync });
        }
      }
    });
  }
  private async retryAfterAuthorization(input: {
    scope: Scope;
    sync: ContextSync;
    configuredSync: ConfiguredSync;
  }) {
    const { scope, configuredSync } = input;
    if (!accessIssue(configuredSync) || requiresReprocessing(input)) {
      return;
    }
    const resource = { ...scope, id: configuredSync.id };
    if (!configuredSync.enabled) {
      await this.input.sync.api.setEnabled({ ...resource, enabled: true });
    } else if (configuredSync.status === 'retrying') {
      this.input.sync.api.runNow(resource);
    }
  }
  async update(input: { actorId: string; key: string; action: ManagedSyncAction }) {
    const scope = this.scope(input.actorId);
    await this.serial(() => this.updateSync({ ...input, scope }));
  }
  private async updateSync({
    scope,
    key,
    action,
  }: {
    scope: Scope;
    key: string;
    action: ManagedSyncAction;
  }) {
    const { sync } = this.input.catalog.sync(key);
    const configuredSync = this.configuredSync({ scope, sync });
    if (!configuredSync) {
      throw new NotFoundError('Connect your account first.');
    }
    const resource = { ...scope, id: configuredSync.id };
    const reprocess = requiresReprocessing({ sync, configuredSync });
    if (reprocess && action !== 'resync') {
      throw new BadRequestError('Reprocess history to resume syncing.');
    }
    if (action === 'pause' || action === 'resume') {
      await this.input.sync.api.setEnabled({ ...resource, enabled: action === 'resume' });
      return;
    }
    if (!configuredSync.enabled && !reprocess) {
      throw new BadRequestError('Resume the sync first.');
    }
    for (const id of this.queue({ ...scope, syncId: resource.id }).blocked) {
      this.input.sync.api.retryDelivery({ ...scope, syncId: resource.id, id });
    }
    if (reprocess) {
      await this.input.sync.api.setEnabled({ ...resource, enabled: true });
    }
    if (action === 'resync') {
      await this.input.sync.api.resync(resource);
    } else {
      this.input.sync.api.runNow(resource);
    }
  }
}
export type ManagedSyncsServiceContract = Pick<
  ManagedSyncsService,
  | 'list'
  | 'configureApp'
  | 'configureApiKey'
  | 'connect'
  | 'reauthorize'
  | 'completeConnection'
  | 'update'
>;
