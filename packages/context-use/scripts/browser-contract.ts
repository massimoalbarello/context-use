import type { createHeadlessApp } from '../src/app.ts';
import type { passkeyChangeApproval } from '../src/lib/auth/passkey-changes.ts';

// Declaration emit expands these projections without carrying server inputs into the client.
declare const app: ReturnType<typeof createHeadlessApp>;
declare const plugin: ReturnType<typeof passkeyChangeApproval>;

export const routes = app['~Routes'];
export const passkeyPlugin = { id: plugin.id, endpoints: plugin.endpoints };
