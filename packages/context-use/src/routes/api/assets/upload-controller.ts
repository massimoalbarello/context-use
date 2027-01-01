import { Elysia, StatusMap } from 'elysia';
import { type Auth, SESSION_SECURITY_SCHEME } from '#backend/lib/auth/better-auth.ts';
import { requireSession } from '#backend/lib/auth/plugin.ts';
import { ErrorResponseSchema, UnauthorizedError } from '#backend/lib/errors.ts';
import { authenticateApiKey } from '#backend/routes/api/api-keys/authenticate.ts';
import { API_KEY_SECURITY_SCHEME } from '#backend/routes/api/api-keys/model.ts';
import {
  AssetSchema,
  assetResponse,
  CreateAssetBodySchema,
} from '#backend/routes/api/assets/model.ts';
import { changeMessagePlugin } from '#backend/routes/api/change-message.ts';
import { ResourceNameConflictSchema } from '#backend/routes/api/model.ts';
import type { ApiKeyAuthenticationContract } from '#backend/services/api-keys/service.ts';
import type { AssetsServiceContract } from '#backend/services/assets/service.ts';

export function createAssetUploadController({
  auth,
  apiKeysService,
  assetsService,
}: {
  auth: Auth;
  apiKeysService: ApiKeyAuthenticationContract | null;
  assetsService: AssetsServiceContract;
}) {
  return new Elysia()
    .use(changeMessagePlugin)
    .resolve(async ({ request }) => {
      if (!request.headers.has('authorization')) {
        const { user } = await requireSession({ auth, request });
        return { uploader: { ownerId: user.id, clientName: null } };
      }
      const principal = apiKeysService && (await authenticateApiKey({ request, apiKeysService }));
      if (!principal) {
        throw new UnauthorizedError();
      }
      return { uploader: { ownerId: principal.ownerId, clientName: principal.name } };
    })
    .post(
      '/assets',
      async ({ body, uploader, status }) => {
        const result = await assetsService.create({
          change: { clientName: uploader.clientName, message: body.changeMessage },
          ownerId: uploader.ownerId,
          name: body.name,
          file: body.file,
          sourceCreatedAt: body.sourceCreatedAt,
          allowDuplicate: body.allowDuplicate,
        });
        if (result.state === 'created') {
          return status(StatusMap.Created, assetResponse(result.asset));
        }
        if (result.state === 'name_conflict') {
          return status(StatusMap.Conflict, {
            error:
              'An asset with this name already exists. Use a more specific name or keep this name anyway.',
            nameConflict: true as const,
          });
        }
        return status(StatusMap['Bad Request'], { error: result.message });
      },
      {
        changeMessage: true,
        detail: {
          tags: ['Assets'],
          summary: 'Upload an asset',
          security: [{ [SESSION_SECURITY_SCHEME]: [] }, { [API_KEY_SECURITY_SCHEME]: [] }],
        },
        body: CreateAssetBodySchema,
        response: {
          [StatusMap.Created]: AssetSchema,
          [StatusMap.Unauthorized]: ErrorResponseSchema,
          [StatusMap.Forbidden]: ErrorResponseSchema,
          [StatusMap['Bad Request']]: ErrorResponseSchema,
          [StatusMap.Conflict]: ResourceNameConflictSchema,
        },
      },
    );
}
