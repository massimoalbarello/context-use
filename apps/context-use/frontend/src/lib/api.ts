import type { ContextUse } from '@context-use/context-use';
import { type Treaty, treaty } from '@elysiajs/eden';

type App = ContextUse['app'];

import { applicationOrigin } from './application-origin';

// Same origin in both environments: in production the backend serves the frontend,
// in development Vite proxies the API prefix to the backend.
// The annotation is required: the inferred type isn't portable across packages.
export const api: Treaty.Create<App> = treaty<App>(applicationOrigin());
