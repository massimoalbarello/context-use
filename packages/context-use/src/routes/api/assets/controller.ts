import { Elysia, StatusMap } from 'elysia';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { createAuthPlugin } from '#backend/lib/auth/plugin.ts';
import { ErrorResponseSchema } from '#backend/lib/errors.ts';
import { AssetListQuerySchema, AssetListSchema } from '#backend/routes/api/assets/model.ts';
import { assetSummaryResponse } from '#backend/routes/api/assets/summary-model.ts';
import { DEFAULT_LIST_LIMIT } from '#backend/routes/api/model.ts';
import type { AssetsServiceContract } from '#backend/services/assets/service.ts';

export function createAssetsController({
  auth,
  assetsService,
}: {
  auth: Auth;
  assetsService: AssetsServiceContract;
}) {
  return new Elysia()
    .use(createAuthPlugin({ auth }))
    .guard({ auth: true, response: { [StatusMap.Unauthorized]: ErrorResponseSchema } })
    .get(
      '/assets',
      async ({ query, user, status }) => {
        const page = await assetsService.list({
          ownerId: user.id,
          limit: query.limit ?? DEFAULT_LIST_LIMIT,
          offset: query.offset ?? 0,
          status: query.status,
          visibility: query.visibility,
          kind: query.kind,
        });
        return status(StatusMap.OK, { ...page, items: page.items.map(assetSummaryResponse) });
      },
      {
        detail: { tags: ['Assets'], summary: 'List active assets' },
        query: AssetListQuerySchema,
        response: { [StatusMap.OK]: AssetListSchema },
      },
    );
}
