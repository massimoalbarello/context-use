import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { UnauthorizedError } from '#backend/lib/errors.ts';
import type { PublicResourcesServiceContract } from '#backend/services/public-resources/service.ts';

export function publishedResources({
  resources,
  ownerId,
}: {
  resources: PublicResourcesServiceContract;
  ownerId: string;
}) {
  return {
    homepageContent: () => resources.homepageContent({ ownerId }),
    index: resources.index.bind(resources),
    assetContent: resources.assetContent.bind(resources),
    pageContent: resources.pageContent.bind(resources),
    entityContent: resources.entityContent.bind(resources),
    recordContent: resources.recordContent.bind(resources),
  };
}

export function ownerPagePreview({
  auth,
  resources,
}: {
  auth: Pick<Auth, 'getSession'>;
  resources: PublicResourcesServiceContract;
}) {
  return async ({
    headers,
    readableId,
    revisionNumber,
  }: {
    headers: Headers;
    readableId: string;
    revisionNumber: number;
  }) => {
    const session = await auth.getSession({ headers });
    if (!session) {
      throw new UnauthorizedError();
    }
    return resources.pagePreview({ ownerId: session.user.id, readableId, revisionNumber });
  };
}
