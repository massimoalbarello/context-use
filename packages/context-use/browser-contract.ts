import type { createHeadlessApp } from './src/app.ts';
import type { clientSessions } from './src/lib/auth/client-sessions.ts';
import type { passkeyChangeApproval } from './src/lib/auth/passkey-changes.ts';
import type { createFaceRecognitionRoutes } from './src/routes/face-recognition.ts';
import type { createSyncRoutes } from './src/routes/syncs.ts';

// Declaration emit expands these projections without carrying server inputs into the client.
declare const app: ReturnType<typeof createHeadlessApp>;
declare const faceRecognition: ReturnType<typeof createFaceRecognitionRoutes>;
declare const sync: ReturnType<typeof createSyncRoutes>;
declare const clients: ReturnType<typeof clientSessions>;
declare const plugin: ReturnType<typeof passkeyChangeApproval>;

export const routes = app['~Routes'];
export const faceRecognitionRoutes = faceRecognition['~Routes'];
export const syncRoutes = sync['~Routes'];
export const passkeyPlugin = { id: plugin.id, endpoints: plugin.endpoints };

export const clientSessionsPlugin = {
  id: clients.id,
  endpoints: {
    listConnectedClients: clients.endpoints.listConnectedClients,
    renameClient: clients.endpoints.renameClient,
    disconnectClient: clients.endpoints.disconnectClient,
    electronTransferUser: clients.endpoints.electronTransferUser,
  },
};
