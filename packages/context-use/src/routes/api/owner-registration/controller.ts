import { Elysia, StatusMap } from 'elysia';
import type { Auth } from '#backend/lib/auth/better-auth.ts';
import { ErrorResponseSchema } from '#backend/lib/errors.ts';
import { OwnerRegistrationStatusSchema } from '#backend/routes/api/owner-registration/model.ts';
import type { OwnerRegistrationServiceContract } from '#backend/services/owner-registration/service.ts';

export function createOwnerRegistrationController({
  auth,
  ownerRegistrationService,
}: {
  auth: Auth;
  ownerRegistrationService: OwnerRegistrationServiceContract;
}) {
  return new Elysia().get(
    '/owner-registration',
    async ({ status, request }) => {
      const authenticated =
        request.headers.has('cookie') && !!(await auth.getSession({ headers: request.headers }));
      return status(StatusMap.OK, await ownerRegistrationService.status({ authenticated }));
    },
    {
      detail: {
        tags: ['Owner registration'],
        summary: 'Read owner registration status',
        description: 'Reports whether this Context Use instance already has an owner passkey.',
      },
      response: {
        [StatusMap.OK]: OwnerRegistrationStatusSchema,
        [StatusMap['Internal Server Error']]: ErrorResponseSchema,
      },
    },
  );
}
