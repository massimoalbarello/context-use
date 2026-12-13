import type {
  ContextUseApiWithFaceRecognition,
  ContextUseApiWithSync,
} from '@context-use/context-use/client';
import { type Treaty, treaty } from '@elysiajs/eden';

import { applicationOrigin } from './application-origin';

type DashboardApi = ContextUseApiWithSync & ContextUseApiWithFaceRecognition;

// Same origin in both environments: in production the backend serves the frontend,
// in development Vite proxies the API prefix to the backend.
// The annotation is required: the inferred type isn't portable across packages.
export const api: Treaty.Create<DashboardApi> = treaty<DashboardApi>(applicationOrigin());
