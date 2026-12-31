import type { CollectionQuery } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DeferredAsset } from '../components/assets/deferred-asset';
import { RecordProse } from '../components/records/record-prose';
import { internalLink } from '../lib/internal-link';
import { AssetEmbed, AssetPreview } from './asset-preview';
import type { McpAppClient, McpRecord, Page } from './client';
import { CollectionPreview, PreviewCollections } from './collection-preview';
import { PageDetail } from './page-detail';
import { PageEditor } from './page-editor';
import { resourceQueryKey } from './queries';
import { EntityPreview } from './resource-preview';
import { useContentSize, WidgetLoading } from './widget-loading';

export function ResourceViewer({
  client,
  initialAddress,
  initialNotice = '',
}: {
  client: McpAppClient;
  initialAddress?: string;
  initialNotice?: string;
}) {
  const [filters, setFilters] = useState<Record<string, CollectionQuery>>({});
  const [path, setPath] = useState<string[]>(initialAddress ? [initialAddress] : []);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState(initialNotice);
  const queryClient = useQueryClient();
  const address = path.at(-1);
  useContentSize({ client, ready: !address });
  const open = (next: string) => {
    setNotice('');
    setEditing(false);
    setPath((prev) => (prev.at(-1) === next ? prev : [...prev, next]));
  };
  const saved = (page: Page) => {
    queryClient.setQueryData(resourceQueryKey(page.address), { kind: 'page', value: page });
    setEditing(false);
    setNotice('Page saved.');
  };
  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-border border-b pb-4">
        <span className="font-semibold text-sm">context-use</span>
        {path.length > 1 && !editing && (
          <Button
            variant="outline"
            onClick={() => {
              setPath(path.slice(0, -1));
              setNotice('');
            }}
          >
            Back
          </Button>
        )}
      </header>
      {notice && (
        <p role="status" className="mb-4 text-muted-foreground text-sm">
          {notice}
        </p>
      )}
      {address && (
        <ResourceDetail
          key={address}
          query={filters[address] ?? {}}
          onChange={(query) => setFilters((prev) => ({ ...prev, [address]: query }))}
          address={address}
          client={client}
          editing={editing}
          onOpen={open}
          onEdit={() => {
            setEditing(true);
            setNotice('');
          }}
          onCancel={() => setEditing(false)}
          onSaved={saved}
        />
      )}
    </main>
  );
}

function ResourceDetail({
  query,
  onChange,
  address,
  client,
  editing,
  onOpen,
  onEdit,
  onCancel,
  onSaved,
}: {
  address: string;
  query: CollectionQuery;
  onChange: (query: CollectionQuery) => void;
  client: McpAppClient;
  editing: boolean;
  onOpen: (address: string) => void;
  onEdit: () => void;
  onCancel: () => void;
  onSaved: (page: Page) => void;
}) {
  const canonical = address.split('#')[0]!;
  const detail = useQuery({
    queryKey: resourceQueryKey(canonical),
    queryFn: () => client.resource(canonical),
  });
  useContentSize({ client, ready: !detail.isPending });
  if (!detail.data) {
    return detail.error ? (
      <div role="alert">
        <p>{detail.error.message}</p>
        <Button variant="outline" onClick={() => void detail.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <WidgetLoading label="Loading preview" />
    );
  }
  switch (detail.data.kind) {
    case 'collection':
      return (
        <CollectionPreview
          collection={detail.data.value}
          client={client}
          onOpen={onOpen}
          query={query}
          onChange={onChange}
        />
      );
    case 'record':
      return <RecordPreview record={detail.data.value} client={client} onOpen={onOpen} />;
    case 'entity':
      return <EntityPreview entity={detail.data.value} client={client} onOpen={onOpen} />;
    case 'asset':
      return <AssetPreview onOpen={onOpen} result={detail.data} client={client} />;
    case 'page':
      return editing ? (
        <PageEditor
          page={detail.data.value}
          client={client}
          onSaved={onSaved}
          onCancel={onCancel}
        />
      ) : (
        <PageDetail
          page={detail.data.value}
          client={client}
          address={address}
          onOpen={onOpen}
          onEdit={onEdit}
        />
      );
  }
}

function RecordPreview({
  record,
  client,
  onOpen,
}: {
  record: McpRecord;
  client: McpAppClient;
  onOpen: (address: string) => void;
}) {
  const [linkError, setLinkError] = useState(false);
  return (
    <section className="grid grid-cols-1 gap-5">
      <header>
        <p className="mb-2 text-muted-foreground text-sm">
          {record.source.provider} · {record.source.kind}
        </p>
        <h1 className="break-words font-semibold text-2xl">{record.title}</h1>
      </header>
      <PreviewCollections resource={record} onOpen={onOpen} />
      {linkError && <p role="alert">Could not open this link. Try again.</p>}
      <RecordProse
        markdown={record.body}
        label={record.title}
        renderLink={({ href, children }) =>
          href ? (
            <button
              type="button"
              className="font-medium underline underline-offset-4"
              onClick={() => {
                if (internalLink(href)?.kind === 'asset') {
                  onOpen(href);
                  return;
                }
                void client.app.openLink({ url: href }).catch(() => setLinkError(true));
              }}
            >
              {children}
            </button>
          ) : (
            <span>{children}</span>
          )
        }
        renderAsset={({ address, alt, className, linked }) => (
          <DeferredAsset className={className}>
            <AssetEmbed
              address={address}
              client={client}
              alt={alt}
              linked={linked}
              onOpen={onOpen}
            />
          </DeferredAsset>
        )}
      />
    </section>
  );
}
