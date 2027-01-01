import { Button } from '@repo/ui/button';
import { useForm } from '@tanstack/react-form';
import { useLoginForm } from '../../lib/hooks/use-login-form';
import { Field, FieldError, FieldGroup, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';

export function LoginForm({
  ownerRegistered,
  redirectTo,
  setupCodeRequired,
}: {
  ownerRegistered: boolean;
  setupCodeRequired?: boolean;
  redirectTo: string;
}) {
  const { isSigningUp, pending, error, submit } = useLoginForm({
    ownerRegistered,
    redirectTo,
  });
  const form = useForm({
    defaultValues: { setupCode: '' },
    onSubmit: ({ value }) => submit(setupCodeRequired ? value.setupCode.trim() : undefined),
  });
  const passkeysSupported =
    window.isSecureContext && typeof window.PublicKeyCredential !== 'undefined';

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {setupCodeRequired && (
        <form.Field name="setupCode">
          {(field) => (
            <Field>
              <FieldLabel htmlFor="setupCode">Setup code from Context Use Desktop</FieldLabel>
              <Input
                id="setupCode"
                type="password"
                autoComplete="off"
                required
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            </Field>
          )}
        </form.Field>
      )}
      {(!passkeysSupported || error) && (
        <FieldGroup>
          {!passkeysSupported && (
            <FieldError>Passkeys require a supported browser in a secure context.</FieldError>
          )}

          {error && (
            <FieldError className="wrap-anywhere whitespace-pre-line leading-relaxed">
              {error.message}
            </FieldError>
          )}
        </FieldGroup>
      )}

      <Button type="submit" disabled={pending || !passkeysSupported} size="lg" className="w-full">
        {isSigningUp ? 'Create account' : 'Sign in'}
      </Button>
    </form>
  );
}
