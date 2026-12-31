import { useQuery } from '@tanstack/react-query';
import { EntityAvatar } from '../components/entities/entity-link';
import type { McpAppClient } from './client';
import { resourceQueryKey } from './queries';

function previewQuery({ client, address }: { client: McpAppClient; address: string }) {
  return {
    queryKey: resourceQueryKey(address),
    queryFn: () => client.readAsset(address),
    select: (result: Awaited<ReturnType<McpAppClient['readAsset']>>) => result.imageSrc,
    staleTime: Infinity,
  };
}

export function PreviewPortrait({
  client,
  address,
  name,
  size,
  className,
}: {
  client: McpAppClient;
  address: string;
  name: string;
  size?: 'sm';
  className?: string;
}) {
  const image = useQuery(previewQuery({ client, address }));
  return <EntityAvatar entity={{ name }} imageSrc={image.data} size={size} className={className} />;
}

export function InlinePortrait({
  client,
  address,
  name,
}: {
  client?: McpAppClient;
  address?: string;
  name: string;
}) {
  return client && address ? (
    <PreviewPortrait client={client} address={address} name={name} size="sm" />
  ) : (
    <EntityAvatar entity={{ name }} size="sm" />
  );
}
