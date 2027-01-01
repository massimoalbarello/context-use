import { createFileRoute, redirect } from '@tanstack/react-router';
import { AuthLayout } from '../components/auth/auth-layout';
import { LoginForm } from '../components/auth/login-form';
import { internalAppPath } from '../lib/internal-app-path';
import { MAIN_KNOWLEDGE_PATH } from '../lib/knowledge-navigation';
import { ownerRegistrationQueryOptions } from '../queries/owner-registration';

const DEFAULT_REDIRECT = MAIN_KNOWLEDGE_PATH;

export const Route = createFileRoute('/app/login')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: internalAppPath(search.redirect),
  }),
  beforeLoad: ({ context, search }) => {
    if (context.session) {
      throw redirect({ href: search.redirect ?? DEFAULT_REDIRECT });
    }
    return context.queryClient.fetchQuery(ownerRegistrationQueryOptions);
  },
  component: RouteComponent,
});

function RouteComponent() {
  const { ownerRegistered, setupCodeRequired } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <AuthLayout title={ownerRegistered ? 'Sign in' : 'Create your account'}>
      <p className="mt-4 text-base text-muted-foreground leading-relaxed">
        {ownerRegistered ? 'Use your passkey to continue.' : 'Use a passkey to get started.'}
      </p>
      <div className="mt-8">
        <LoginForm
          ownerRegistered={ownerRegistered}
          setupCodeRequired={setupCodeRequired}
          redirectTo={search.redirect ?? DEFAULT_REDIRECT}
        />
      </div>
    </AuthLayout>
  );
}
