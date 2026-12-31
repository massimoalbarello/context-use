import type { ReactNode } from 'react';
import { internalLink } from '../../lib/internal-link';
import { AssetMarkdownEmbed, AssetMarkdownLink } from '../assets/asset-markdown';
import { RecordProse } from './record-prose';

function ContextRecordLink({ href, children }: { href?: string; children: ReactNode }) {
  const asset = href ? internalLink(href) : null;
  if (asset?.kind === 'asset') {
    return <AssetMarkdownLink readableId={asset.readableId}>{children}</AssetMarkdownLink>;
  }
  if (!href) {
    return <span>{children}</span>;
  }
  return (
    <a
      className="font-medium text-foreground underline decoration-foreground/35 underline-offset-4 hover:decoration-foreground"
      href={href}
      target="_blank"
      rel="noreferrer noopener"
    >
      {children}
    </a>
  );
}

export function ContextRecordMarkdown({ markdown, label }: { markdown: string; label: string }) {
  return (
    <RecordProse
      markdown={markdown}
      label={label}
      renderLink={(props) => <ContextRecordLink {...props} />}
      renderAsset={({ readableId, alt, className, linked }) => (
        <AssetMarkdownEmbed
          readableId={readableId}
          alt={alt}
          className={className}
          linked={linked}
        />
      )}
    />
  );
}
