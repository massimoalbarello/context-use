import type { AgentCommand, AgentEvent, AgentState, HistoryPage } from '@repo/agent/protocol';
import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createParser } from 'eventsource-parser';

import { assetsQueryKey } from './assets';
import { collectionsQueryKey } from './collections';
import { entitiesQueryKey } from './entities';
import { historyQueryKey } from './history';
import { pagesQueryKey } from './pages';
import { profileQueryKey } from './profile';
import { recordsQueryKey } from './records';

const key = ['agent'] as const;
async function request({
  options,
  query = '',
  stream = false,
}: {
  options: RequestInit;
  query?: string;
  stream?: boolean;
}) {
  const endpoint = window.contextLinkedDesktop ? 'context-agent://desktop/api/agent' : '/api/agent';
  const response = await fetch(`${endpoint}${query}`, {
    ...options,
    headers: { 'x-context-agent': '1', accept: stream ? 'text/event-stream' : 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Couldn’t reach the agent. Try again.');
  }
  return response;
}
async function snapshot(options: RequestInit): Promise<AgentState> {
  return (await request({ options })).json();
}

function historyKey({ connectionId, before }: Pick<AgentState, 'connectionId' | 'before'>) {
  return [...key, 'history', connectionId, before] as const;
}

// Keep the loaded pages anchored when a new message moves the latest page forward.
function mergeSnapshot({ cache, next }: { cache: QueryClient; next: AgentState }) {
  const current = cache.getQueryData<AgentState>(key);
  if (
    !current?.before ||
    !next.before ||
    current.connectionId !== next.connectionId ||
    next.before <= current.before
  ) {
    return next;
  }
  const older = cache.getQueryState(historyKey(current));
  if (!older?.data && older?.fetchStatus !== 'fetching') {
    return next;
  }
  const overlap = current.messages.findIndex((message) => message.id === next.before);
  if (overlap < 1) {
    return next;
  }
  return {
    ...next,
    before: current.before,
    messages: [...current.messages.slice(0, overlap), ...next.messages],
  };
}

export function useOlderMessages({
  connectionId,
  before,
}: Pick<AgentState, 'connectionId' | 'before'>) {
  return useInfiniteQuery({
    queryKey: historyKey({ connectionId, before }),
    enabled: false,
    initialPageParam: before,
    queryFn: async ({ pageParam, signal }): Promise<HistoryPage> => {
      const query = `?${new URLSearchParams({ connectionId, before: String(pageParam) })}`;
      return (await request({ options: { signal }, query })).json();
    },
    getNextPageParam: (page) => page.before,
  });
}

function update({
  state,
  event,
}: {
  state: AgentState | undefined;
  event: Exclude<AgentEvent, { type: 'state' }>;
}) {
  if (!state?.status) {
    return state;
  }
  if (event.type === 'progress') {
    return { ...state, status: event.status, activity: event.activity, upload: event.upload };
  }
  const last = state.messages.at(-1);
  if (!last || last.id !== undefined || last.role !== 'assistant') {
    return state;
  }
  const reply = { ...last };
  if (event.type === 'delta') {
    reply.text += event.text;
  } else if (!last.addresses.includes(event.address)) {
    reply.addresses = [...last.addresses, event.address];
  }
  return { ...state, messages: [...state.messages.slice(0, -1), reply] };
}

function refreshWorkspace(cache: QueryClient) {
  for (const queryKey of [
    assetsQueryKey,
    collectionsQueryKey,
    entitiesQueryKey,
    historyQueryKey,
    pagesQueryKey,
    profileQueryKey,
    recordsQueryKey,
  ]) {
    void cache.invalidateQueries({ queryKey });
  }
}

async function follow({ cache, signal }: { cache: QueryClient; signal: AbortSignal }) {
  const response = await request({ options: { signal }, stream: true });
  if (!response.body) {
    throw new Error('No agent stream.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let initial = true;
  let complete = false;
  const parser = createParser({
    onEvent({ data }) {
      const event = JSON.parse(data) as AgentEvent;
      cache.setQueryData<AgentState>(key, (state) =>
        event.type === 'state'
          ? mergeSnapshot({ cache, next: event.state })
          : update({ state, event }),
      );
      if (
        (event.type === 'resource' && event.changed) ||
        (initial && event.type === 'state' && event.state.messages.at(-1)?.addresses.length)
      ) {
        refreshWorkspace(cache);
      }
      initial = false;
      complete = event.type === 'state' && !event.state.status;
    },
  });
  try {
    while (!complete) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        throw new Error('The agent stream was interrupted.');
      }
      parser.feed(decoder.decode(value, { stream: true }));
    }
    return true;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export function useAgent() {
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ client, signal }) =>
      mergeSnapshot({ cache: client, next: await snapshot({ signal }) }),
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const stream = useQuery({
    queryKey: [...key, 'events', query.data?.connectionId],
    queryFn: ({ client, signal }) => follow({ cache: client, signal }),
    enabled: Boolean(query.data?.status),
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: true,
    gcTime: 0,
  });
  return { ...query, interrupted: stream.failureCount > 0 };
}

export function useAgentCommand() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ command, file }: { command: AgentCommand; file?: File }) => {
      const body = new FormData();
      body.set('command', JSON.stringify(command));
      if (file) {
        body.set('file', file);
      }
      return snapshot({ method: 'POST', body });
    },
    onSuccess: async (...[state, { command }]) => {
      if (command.action === 'upload' || command.action === 'stop') {
        return;
      }
      await cache.cancelQueries({ queryKey: key, exact: true });
      cache.setQueryData(key, mergeSnapshot({ cache, next: state }));
      if (command.action === 'send' && !state.status) {
        refreshWorkspace(cache);
      }
    },
    onError: () => cache.invalidateQueries({ queryKey: key, exact: true }),
  });
}
