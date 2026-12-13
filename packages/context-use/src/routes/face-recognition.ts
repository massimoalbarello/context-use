import { Elysia } from 'elysia';
import { API_PATH } from '#backend/lib/api-path.ts';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { createAssetFacesController } from '#backend/routes/api/assets/[assetReadableId]/faces/controller.ts';
import { createFaceRecognitionController } from '#backend/routes/api/face-recognition/controller.ts';
import type { AssetFacesServiceContract } from '#backend/services/assets/faces.ts';

export function createFaceRecognitionRoutes(input: {
  auth: Auth;
  faces: AssetFacesServiceContract;
}) {
  return new Elysia({ prefix: API_PATH })
    .use(createAssetFacesController(input))
    .use(createFaceRecognitionController(input));
}
