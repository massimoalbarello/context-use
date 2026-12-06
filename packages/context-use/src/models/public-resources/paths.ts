export const PUBLIC_RESOURCE_ROUTES = {
  page: '/public/pages/:publicId',
  record: '/public/records/:publicId',
  asset: '/public/assets/:publicId',
  entity: '/public/entities/:publicId',
} as const;

export function publicResourcePath(resource: {
  kind: keyof typeof PUBLIC_RESOURCE_ROUTES;
  publicId: string;
}) {
  return PUBLIC_RESOURCE_ROUTES[resource.kind].replace(
    ':publicId',
    encodeURIComponent(resource.publicId),
  );
}

export function publicDirectoryPath(page: number) {
  return page === 1 ? '/public/directory' : `/public/directory?page=${page}`;
}
