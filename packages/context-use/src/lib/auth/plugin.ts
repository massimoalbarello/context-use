import { Elysia } from 'elysia';
import { type Auth, SESSION_SECURITY_SCHEME } from '#backend/lib/auth/better-auth.ts';
import { ForbiddenError, UnauthorizedError } from '#backend/lib/errors.ts';

export function createAuthPlugin({ auth }: { auth: Auth }) {
  return new Elysia({ name: 'auth' }).macro({
    auth: {
      // Documents the lock on every route that opts in. The 401 it answers with cannot live
      // here too: a macro's `response` reaches the client types but not the spec, so the
      // controllers declare it on their `guard`.
      detail: { security: [{ [SESSION_SECURITY_SCHEME]: [] }] },
      async resolve({ request }) {
        return await requireSession({ auth, request });
      },
    },
  });
}

export async function requireSession({ auth, request }: { auth: Auth; request: Request }) {
  const session = await auth.getSession({ headers: request.headers });
  if (!session) {
    throw new UnauthorizedError();
  }
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
    !auth.passkeyOrigins.includes(request.headers.get('origin') ?? '')
  ) {
    throw new ForbiddenError();
  }
  return { user: session.user, session: session.session };
}
