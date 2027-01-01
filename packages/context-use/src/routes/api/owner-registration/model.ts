import { t } from 'elysia';

export const OwnerRegistrationStatusSchema = t.Object({
  ownerRegistered: t.Boolean(),
  setupCodeRequired: t.Optional(t.Boolean()),
});
