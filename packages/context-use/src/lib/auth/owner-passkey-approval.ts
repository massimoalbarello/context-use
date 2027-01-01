import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import type { passkeyConfiguration } from './passkey-configuration.ts';

export const OWNER_AUTHORIZATION_LIFETIME_MS = 120_000;

export function ownerPasskeyOptions({
  rpID,
  credentialIds,
}: {
  rpID: string;
  credentialIds: string[];
}) {
  return generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    allowCredentials: credentialIds.map((id) => ({ id })),
  });
}

export async function verifyOwnerAssertion({
  passkeys,
  challenge,
  assertion,
  credential,
}: {
  passkeys: ReturnType<typeof passkeyConfiguration>;
  challenge: string;
  assertion: AuthenticationResponseJSON;
  credential: { credentialId: string; publicKey: string; counter: number };
}): Promise<number | null> {
  try {
    const verification = await verifyAuthenticationResponse({
      response: assertion,
      expectedChallenge: challenge,
      expectedOrigin: passkeys.origins,
      expectedRPID: passkeys.rpID,
      credential: {
        id: credential.credentialId,
        publicKey: Buffer.from(credential.publicKey, 'base64'),
        counter: credential.counter,
      },
      requireUserVerification: true,
    });
    return verification.verified && verification.authenticationInfo.userVerified
      ? verification.authenticationInfo.newCounter
      : null;
  } catch {
    return null;
  }
}
