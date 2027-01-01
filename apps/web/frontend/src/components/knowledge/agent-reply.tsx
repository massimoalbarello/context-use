import { CollectionKey } from '@context-use/context-use/client';
import { markdownLinks, remarkTables } from '@context-use/context-use/markdown';
import { ReadingLink } from '@repo/ui/reading-link';
import { getRouteApi, Link } from '@tanstack/react-router';
import type { Paragraph, Root } from 'mdast';
import { memo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import { useNarrowWorkspace } from '../../lib/hooks/use-narrow-workspace';
import { internalLink } from '../../lib/internal-link';
import type { ResourceSelection } from '../../lib/resource-selection';
import { markdownBodyComponents } from '../markdown/markdown-body';
import { markdownTableComponents } from '../markdown/markdown-table';
import { externalRecordUrl } from '../records/record-prose';
import { previewLinkProps, useResourceLink } from './resource-navigation';

const Route = getRouteApi('/app/agent');
const resourcePaths = {
  page: '/app/pages/$id',
  entity: '/app/entities/$id',
  record: '/app/records/$id',
  asset: '/app/assets/$id',
} as const;
type Target = ResourceSelection | { kind: 'collection'; readableId: string };
function agentTarget(address: string): Target | null {
  const prefix = 'context-use://collection/';
  if (address.startsWith(prefix)) {
    const id = CollectionKey.safeParse(address.slice(prefix.length));
    return id.success ? { kind: 'collection', readableId: id.data } : null;
  }
  return internalLink(address);
}
type AgentLinkProps = { children: ReactNode };
function AgentCollectionLink({ id, children }: AgentLinkProps & { id: string }) {
  const navigate = Route.useNavigate();
  const preview = Route.useSearch({ select: (search) => search.preview });
  const narrow = useNarrowWorkspace();
  return (
    <Link
      to="/app/collections/$id"
      params={{ id }}
      search={{}}
      className={inlineLink}
      data-collection-preview={preview === id}
      data-route-selected={preview === id}
      {...previewLinkProps(
        narrow
          ? undefined
          : () => void navigate({ search: { preview: id }, hash: '', resetScroll: false }),
      )}
    >
      {children}
    </Link>
  );
}
function AgentResourceLink({ target, children }: AgentLinkProps & { target: ResourceSelection }) {
  const { onClick, preload, selected } = useResourceLink(target);
  return (
    <Link
      to={resourcePaths[target.kind]}
      params={{ id: target.readableId }}
      search={{}}
      hash={target.fragment}
      onClick={onClick}
      preload={preload}
      data-route-selected={selected}
      className={inlineLink}
    >
      {children}
    </Link>
  );
}
function AgentLink({ target, ...props }: AgentLinkProps & { target: Target }) {
  return target.kind === 'collection' ? (
    <AgentCollectionLink id={target.readableId} {...props} />
  ) : (
    <AgentResourceLink target={target} {...props} />
  );
}

function linkedResources(tree: Root) {
  const linked = new Set<string>();
  for (const { target, embedded } of markdownLinks(tree)) {
    const resource = agentTarget(target.url);
    if (resource && (!embedded || resource.kind === 'asset')) {
      linked.add(`${resource.kind}/${resource.readableId}`);
    }
  }
  return linked;
}

function appendMissingLinks({ tree, addresses }: { tree: Root; addresses: string[] }) {
  if (!addresses.length) {
    return;
  }
  const linked = linkedResources(tree);
  const links: Paragraph = { type: 'paragraph', children: [] };
  for (const url of addresses) {
    const resource = agentTarget(url);
    if (!resource) {
      continue;
    }
    const key = `${resource.kind}/${resource.readableId}`;
    if (linked.has(key)) {
      continue;
    }
    linked.add(key);
    const label = resource.readableId.replaceAll('-', ' ');
    if (links.children.length) {
      links.children.push({ type: 'text', value: ' · ' });
    }
    links.children.push({
      type: 'link',
      url,
      children: [{ type: 'text', value: label.charAt(0).toUpperCase() + label.slice(1) }],
    });
  }
  if (links.children.length) {
    tree.children.push(links);
  }
}

const inlineLink =
  'font-medium underline decoration-foreground/35 underline-offset-4 hover:decoration-foreground';
const replyComponents: Components = {
  ...markdownBodyComponents,
  ...markdownTableComponents,
  h1: ({ children }) => <h2 className="mt-5 mb-2 font-semibold text-xl">{children}</h2>,
  h2: ({ children }) => <h3 className="mt-5 mb-2 font-semibold text-lg">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-4 mb-2 font-semibold text-base">{children}</h4>,
  a: ({ href = '', children }) => {
    const target = agentTarget(href);
    if (target) {
      return <AgentLink target={target}>{children}</AgentLink>;
    }
    return href ? (
      <ReadingLink href={href} origin={window.location.origin} className={inlineLink}>
        {children}
      </ReadingLink>
    ) : (
      children
    );
  },
  img: ({ src, alt }) => {
    const target = typeof src === 'string' ? agentTarget(src) : null;
    return target?.kind === 'asset' ? (
      <AgentLink target={target}>{alt || target.readableId}</AgentLink>
    ) : (
      alt
    );
  },
};

export const AgentReply = memo(function AgentReply({
  text,
  addresses,
}: {
  text: string;
  addresses: string[];
}) {
  return (
    <div className="wrap-anywhere [&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_:is(p,ol,ul,blockquote)]:my-3 [&_:is(p,ol,ul,blockquote)]:text-sm [&_:is(p,ol,ul,blockquote)]:leading-6">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[
          remarkTables,
          () => (tree: Root) => appendMissingLinks({ tree, addresses }),
        ]}
        urlTransform={(url) => (agentTarget(url) ? url : externalRecordUrl(url))}
        components={replyComponents}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});
