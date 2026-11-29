import { oauthProviderClient } from '@better-auth/oauth-provider/client';
import { passkeyClient } from '@better-auth/passkey/client';
import { InferPlugin } from 'better-auth/client';
import { createAuthClient, type ReactAuthClient } from 'better-auth/react';
import type { passkeyChangeApproval } from '#backend/lib/auth/passkey-changes.ts';
import { applicationOrigin } from './application-origin';

const changeApprovalClient = InferPlugin<ReturnType<typeof passkeyChangeApproval>>();

type PasskeyAuthClientOptions = {
  baseURL: string;
  plugins: [
    ReturnType<typeof passkeyClient>,
    ReturnType<typeof oauthProviderClient>,
    typeof changeApprovalClient,
  ];
};

const authClientOptions: PasskeyAuthClientOptions = {
  baseURL: applicationOrigin(),
  plugins: [passkeyClient(), oauthProviderClient(), changeApprovalClient],
};

export const authClient: ReactAuthClient<PasskeyAuthClientOptions> =
  createAuthClient(authClientOptions);

export type Session = typeof authClient.$Infer.Session;
