import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { passkeyClient } from '@better-auth/passkey/client';
import type { ClientSessionsPlugin, PasskeyChangePlugin } from '@context-use/context-use/client';
import { InferPlugin } from 'better-auth/client';
import { createAuthClient, type ReactAuthClient } from 'better-auth/react';
import { applicationOrigin } from './application-origin';

const clientSessions = InferPlugin<ClientSessionsPlugin>();
const changeApprovalClient = InferPlugin<PasskeyChangePlugin>();

type PasskeyAuthClientOptions = {
  baseURL: string;
  plugins: [
    ReturnType<typeof passkeyClient>,
    ReturnType<typeof oauthProviderClient>,
    typeof changeApprovalClient,
    typeof clientSessions,
  ];
};

const authClientOptions: PasskeyAuthClientOptions = {
  baseURL: applicationOrigin(),
  plugins: [passkeyClient(), oauthProviderClient(), changeApprovalClient, clientSessions],
};

export const authClient: ReactAuthClient<PasskeyAuthClientOptions> =
  createAuthClient(authClientOptions);

export type Session = typeof authClient.$Infer.Session;
