import { Collapsible } from '@base-ui/react/collapsible';
import { type AgentState, maxPromptLength } from '@repo/agent/protocol';
import { Button } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { Popover, PopoverContent, PopoverTrigger } from '@repo/ui/popover';
import { useForm } from '@tanstack/react-form';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { ArrowUp, Bot, ChevronDown, LoaderCircle, Square } from 'lucide-react';
import { Fragment, useRef } from 'react';
import {
  CollectionPreview,
  collectionPreviewSearch,
} from '../components/collections/collection-preview';
import { AgentDownload } from '../components/knowledge/agent-download';
import { AgentReply } from '../components/knowledge/agent-reply';
import { KnowledgeSidebar } from '../components/knowledge/knowledge-sidebar';
import {
  KnowledgeWorkspace,
  useKnowledgeWorkspace,
} from '../components/knowledge/knowledge-workspace';
import { KnowledgeWorkspaceDetail } from '../components/knowledge/knowledge-workspace-detail';
import { KnowledgeWorkspaceHeader } from '../components/knowledge/knowledge-workspace-header';
import { ResourceBrowser } from '../components/knowledge/resource-browser';
import { Textarea } from '../components/ui/textarea';
import { hasDesktopAgent } from '../lib/desktop';
import { resourceSearch } from '../lib/resource-selection';
import { useAgent, useAgentCommand, useOlderMessages } from '../queries/agent';

export const Route = createFileRoute('/app/agent')({
  beforeLoad: ({ context, location }) => {
    if (!context.session) {
      throw redirect({ to: '/app/login', search: { redirect: location.href } });
    }
  },
  validateSearch: (search: Record<string, unknown>) => {
    const selection = resourceSearch(search);
    return { ...collectionPreviewSearch(search), ...selection };
  },
  component: AgentRoute,
});

function AgentRoute() {
  const { profile } = Route.useRouteContext();
  if (!profile) {
    return null;
  }
  return (
    <KnowledgeWorkspace>
      <KnowledgeSidebar profile={profile} />
      <KnowledgeWorkspaceDetail>
        {hasDesktopAgent() ? (
          <AgentWorkspace />
        ) : (
          <div className="m-auto w-52 max-w-full overflow-y-auto text-center">
            <Bot className="mx-auto mb-4 size-9" strokeWidth={1.5} />
            <AgentDownload />
          </div>
        )}
      </KnowledgeWorkspaceDetail>
    </KnowledgeWorkspace>
  );
}

function AgentWorkspace() {
  const search = Route.useSearch();
  const { resource } = resourceSearch(search);
  const preview = resource ? undefined : search.preview;
  const navigate = Route.useNavigate();
  const chat = useRef<HTMLDivElement>(null);
  function closeCollection() {
    const link = chat.current?.querySelector<HTMLElement>('[data-collection-preview="true"]');
    void navigate({ search: {}, resetScroll: false }).then(() =>
      link?.focus({ preventScroll: true }),
    );
  }
  return (
    <div className="min-h-0 flex-1 [--preview-width:clamp(20rem,40%,56rem)]">
      <ResourceBrowser from="/app/agent" toolbar={<KnowledgeWorkspaceHeader overlay />}>
        <div
          ref={chat}
          className={cn(
            'flex h-full flex-col pb-6',
            (resource || preview) && 'md:mr-[calc(var(--preview-width)+0.75rem)]',
          )}
        >
          <Agent />
        </div>
        {preview && (
          <CollectionPreview
            from="/app/agent"
            key={preview}
            id={preview}
            onClose={closeCollection}
          />
        )}
      </ResourceBrowser>
    </div>
  );
}

function Agent() {
  const { collapsed } = useKnowledgeWorkspace();
  const query = useAgent();
  const action = useAgentCommand();
  const state = query.data;
  if (!state) {
    return query.isError ? (
      <Button variant="outline" onClick={() => void query.refetch()}>
        Retry loading Agent
      </Button>
    ) : (
      <p role="status">Loading Agent…</p>
    );
  }
  const { account, connectionId, status } = state;
  const error = query.interrupted
    ? 'Reconnecting…'
    : (action.error?.message ?? query.error?.message ?? state.error);
  const inset = collapsed ? 'px-16' : 'px-5';
  return (
    <>
      <div
        className={cn(
          'flex flex-1 scroll-pb-6 flex-col-reverse overflow-y-auto overscroll-contain',
          account && '[mask-image:linear-gradient(to_top,transparent,black_1.5rem)]',
          inset,
        )}
      >
        <div className="mx-auto flex min-h-full w-full max-w-[43rem] shrink-0 flex-col pt-20">
          <h1 className="font-semibold text-3xl tracking-tight">Agent</h1>
          {account ? (
            <Conversation state={state} action={action} />
          ) : (
            <Connect state={state} action={action} />
          )}
        </div>
      </div>
      <div className={inset}>
        <div className="mx-auto max-w-[43rem]">
          {error && (
            <p role="alert" className="mb-3 text-destructive text-sm">
              {error}
            </p>
          )}
          {account && (
            <Composer
              key={connectionId}
              connectionId={connectionId}
              action={action}
              running={Boolean(status)}
            />
          )}
        </div>
      </div>
    </>
  );
}

type AgentAction = ReturnType<typeof useAgentCommand>;

function Connect({ state, action }: { state: AgentState; action: AgentAction }) {
  const { status, accounts } = state;
  const busy = action.isPending;
  const signIn = (registration?: number) =>
    action.mutate({ command: { action: 'connect', registration } });
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto text-center">
      <Bot className="size-9" strokeWidth={1.5} />
      <h2 className="font-semibold text-2xl tracking-tight">Connect your ChatGPT subscription</h2>
      {status ? (
        <>
          <p role="status">{status}</p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => action.mutate({ command: { action: 'stop' } })}
          >
            <Square />
            Stop
          </Button>
        </>
      ) : accounts.length ? (
        <Popover>
          <PopoverTrigger render={<Button data-oai-siwc-button="" disabled={busy} />}>
            Continue with ChatGPT
          </PopoverTrigger>
          <PopoverContent aria-label="Choose a ChatGPT account" className="grid gap-1 p-1.5">
            {accounts.map(({ label, registration }) => (
              <Button key={registration} variant="ghost" onClick={() => signIn(registration)}>
                {accounts.length === 1 ? 'Reconnect previous account' : label}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => signIn()}>
              Sign in with a different account
            </Button>
          </PopoverContent>
        </Popover>
      ) : (
        <Button data-oai-siwc-button="" disabled={busy} onClick={() => signIn()}>
          Continue with ChatGPT
        </Button>
      )}
    </section>
  );
}

function TurnActivity({ state }: { state: AgentState }) {
  const { status, activity, upload } = state;
  const { tools = [], reasoningTokens = 0 } = activity ?? {};
  const last = state.messages.at(-1);
  const showStatus =
    status && !upload && (last?.role !== 'assistant' || !last.text || activity?.callingTool);
  if (!showStatus && !tools.length && !reasoningTokens) {
    return null;
  }
  return (
    <Collapsible.Root className="min-w-0 text-muted-foreground text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {showStatus && (
          <span role="status" className="inline-flex min-w-0 items-center gap-2">
            <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />
            <span className="truncate">{status}</span>
          </span>
        )}
        {tools.length > 0 && (
          <Collapsible.Trigger
            render={<Button variant="ghost" size="sm" />}
            className="group -mx-2"
          >
            {tools.length} {tools.length === 1 ? 'tool call' : 'tool calls'}
            <ChevronDown
              aria-hidden="true"
              className="size-3.5 transition-transform group-data-panel-open:rotate-180 motion-reduce:transition-none"
            />
          </Collapsible.Trigger>
        )}
        {reasoningTokens > 0 && (
          <span className="text-xs tabular-nums">
            {reasoningTokens.toLocaleString()}{' '}
            {reasoningTokens === 1 ? 'reasoning token' : 'reasoning tokens'}
          </span>
        )}
      </div>
      <Collapsible.Panel>
        <ol className="mt-2 ml-2 list-inside list-decimal space-y-1 border-l pl-4 text-sm">
          {tools.map(({ id, title }) => (
            <li key={id}>{title}</li>
          ))}
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

function Conversation({ state, action }: { state: AgentState; action: AgentAction }) {
  const older = useOlderMessages(state);
  const previous =
    older.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.messages) ?? [];
  const messages = [...previous, ...state.messages].filter((m) => m.text || m.addresses.length);
  const { upload } = state;
  const latestRequest = messages.findLast((message) => message.role === 'user');
  return (
    <div role="log" aria-label="Conversation" className="flex flex-1 flex-col justify-end">
      {messages.length ? (
        <div className="grid grid-cols-1 gap-6 py-6">
          {state.before && (!older.data || older.hasNextPage) && (
            <Button
              className="mx-auto"
              variant="ghost"
              disabled={older.isFetching}
              onClick={() => void older.fetchNextPage()}
            >
              {older.isError ? 'Retry loading earlier messages' : 'Show earlier messages'}
            </Button>
          )}
          {messages.map((m) => (
            <Fragment key={m.id ?? 'streaming'}>
              <div
                className={cn(
                  'min-w-0 break-words text-sm leading-6',
                  m.role === 'user'
                    ? 'ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5'
                    : 'w-full',
                )}
              >
                {m.role === 'assistant' ? (
                  <AgentReply text={m.text} addresses={m.addresses} />
                ) : (
                  m.text
                )}
              </div>
              {m === latestRequest && <TurnActivity state={state} />}
            </Fragment>
          ))}
          {upload && (
            <label className="grid min-w-0 gap-2 text-sm">
              <span className="truncate">Choose a file to upload as “{upload.name}”</span>
              <input
                type="file"
                key={upload.id}
                disabled={action.isPending}
                className="min-w-0 file:mr-3 file:cursor-pointer file:rounded-full file:bg-primary file:px-4 file:py-2 file:text-primary-foreground"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    action.mutate({ command: { action: 'upload', id: upload.id }, file });
                  }
                }}
              />
            </label>
          )}
        </div>
      ) : (
        <div className="m-auto max-w-sm text-center">
          <h2 className="font-semibold text-xl">What would you like to work on?</h2>
          <p className="mt-2 text-muted-foreground text-sm">
            Try “Create a page that summarizes my recent projects and references the original
            pages.”
          </p>
        </div>
      )}
    </div>
  );
}

function Composer({
  action,
  connectionId,
  running,
}: {
  action: AgentAction;
  connectionId: string;
  running: boolean;
}) {
  const form = useForm({
    defaultValues: { prompt: '' },
    onSubmit: ({ value, formApi }) => {
      if (running || action.isPending || !value.prompt.trim()) {
        return;
      }
      action.mutate(
        { command: { action: 'send', connectionId, text: value.prompt } },
        {
          onSuccess() {
            if (formApi.state.values.prompt === value.prompt) {
              formApi.reset();
            }
          },
        },
      );
    },
  });
  return (
    <form
      data-slot="agent-composer"
      className="relative rounded-2xl bg-card"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="prompt">
        {(field) => (
          <>
            <Textarea
              aria-label="Message Agent"
              placeholder="Curate your context…"
              className="max-h-44 min-h-24 resize-none rounded-2xl p-4 pr-16"
              maxLength={maxPromptLength}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void form.handleSubmit();
                }
              }}
            />
            <Button
              type={running ? 'button' : 'submit'}
              shape="round"
              className="absolute right-3 bottom-3"
              aria-label={running ? 'Stop' : 'Send message'}
              size="icon"
              disabled={action.isPending || (!running && !field.state.value.trim())}
              onClick={running ? () => action.mutate({ command: { action: 'stop' } }) : undefined}
            >
              {running ? <Square className="size-3 fill-current" /> : <ArrowUp />}
            </Button>
          </>
        )}
      </form.Field>
    </form>
  );
}
