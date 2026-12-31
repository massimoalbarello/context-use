import { cn } from '@repo/ui/class-names';
import { Link } from '@tanstack/react-router';
import { File, Image as ImageIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  assetContentUrl,
  assetTypeLabel,
  formatAssetSize,
  isEmbeddableAsset,
} from '../../lib/asset-presentation';
import type { AssetSummary } from '../../queries/assets';
import { resourceCardVariants } from '../knowledge/resource-list';
import { useResourceLink } from '../knowledge/resource-navigation';
import { PublicBadge } from '../publications/publication-appearance';
import { Badge } from '../ui/badge';

type AssetName = Pick<AssetSummary, 'readableId' | 'name'>;
type AssetIdentity = Pick<AssetSummary, 'readableId' | 'name' | 'mediaType' | 'extension'> &
  Partial<Pick<AssetSummary, 'archivedAt' | 'publishedAt' | 'sizeBytes' | 'sourceCreatedAt'>>;

type AssetLinkProps =
  | { asset: AssetName; presentation: 'inline'; active?: never; children?: ReactNode }
  | { asset: AssetIdentity; presentation: 'card'; active?: boolean; children?: never };

export function AssetCardContent({
  asset,
  thumbnail,
}: {
  asset: AssetIdentity;
  thumbnail?: ReactNode;
}) {
  const embeddable = isEmbeddableAsset(asset);
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
        {thumbnail ??
          (embeddable ? (
            <img
              className="size-full object-cover"
              src={assetContentUrl({
                readableId: asset.readableId,
                includeArchived: !!asset.archivedAt,
              })}
              alt=""
            />
          ) : (
            <File className="size-5 stroke-[1.4]" aria-hidden="true" />
          ))}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <strong className="truncate font-semibold text-sm">{asset.name}</strong>
        <small className="truncate text-muted-foreground text-xs">
          {asset.sourceCreatedAt && (
            <>
              <time dateTime={asset.sourceCreatedAt.toISOString()}>
                {asset.sourceCreatedAt.toLocaleDateString()}
              </time>{' '}
              ·{' '}
            </>
          )}
          {assetTypeLabel(asset)}
          {asset.sizeBytes != null && ` · ${formatAssetSize(asset.sizeBytes)}`}
        </small>
      </span>
      {asset.archivedAt ? (
        <Badge variant="secondary">Archived</Badge>
      ) : (
        asset.publishedAt != null && <PublicBadge />
      )}
    </>
  );
}

export function InlineAsset({ children }: { children: ReactNode }) {
  return (
    <>
      <ImageIcon className="mr-1 inline size-4" aria-hidden="true" />
      {children}
    </>
  );
}

export function AssetLink({ asset, presentation, active, children }: AssetLinkProps) {
  const resourceLink = useResourceLink({ kind: 'asset', readableId: asset.readableId });
  if (presentation === 'inline') {
    return (
      <Link
        onClick={resourceLink.onClick}
        preload={resourceLink.preload}
        className="font-medium text-foreground underline decoration-foreground/35 underline-offset-4"
        to="/app/assets/$id"
        params={{ id: asset.readableId }}
      >
        <InlineAsset>{children ?? asset.name}</InlineAsset>
      </Link>
    );
  }
  return (
    <Link
      onClick={resourceLink.onClick}
      preload={resourceLink.preload}
      className={cn(resourceCardVariants(), 'transition')}
      to="/app/assets/$id"
      params={{ id: asset.readableId }}
      data-route-selected={(resourceLink.selected ?? active) ? 'true' : undefined}
      aria-current={(resourceLink.selected ?? active) ? 'page' : undefined}
    >
      <AssetCardContent asset={asset} />
    </Link>
  );
}
