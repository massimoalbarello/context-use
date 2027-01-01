import { useNavigate } from '@tanstack/react-router';
import { useSignIn } from './use-sign-in';
import { useSignUp } from './use-sign-up';

export type LoginFormState = {
  isSigningUp: boolean;
  pending: boolean;
  error: Error | null;
  submit: (input: { clientName: string; setupCode?: string }) => void;
};

export function useLoginForm({
  ownerRegistered,
  redirectTo,
}: {
  ownerRegistered: boolean;
  redirectTo: string;
}): LoginFormState {
  const navigate = useNavigate();
  const isSigningUp = !ownerRegistered;
  const signIn = useSignIn();
  const signUp = useSignUp();
  const mutation = isSigningUp ? signUp : signIn;

  const submit: LoginFormState['submit'] = (input) => {
    const onSuccess = async () => {
      await navigate({ href: redirectTo, replace: true });
    };

    if (isSigningUp) {
      signUp.mutate(input, { onSuccess });
      return;
    }
    signIn.mutate(input.clientName, { onSuccess });
  };

  return {
    isSigningUp,
    pending: mutation.isPending,
    error: mutation.error,
    submit,
  };
}
