import { t } from 'elysia';

export const OwnerRegistrationStatusSchema = t.Object({
  workspaceDigest: t.Optional(t.String()),
  ownerRegistered: t.Boolean(),
  setupCodeRequired: t.Optional(t.Boolean()),
});
