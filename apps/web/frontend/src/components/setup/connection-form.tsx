import { Button } from '@repo/ui/button';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { desktopClientName } from '../../lib/client-name';
import type { DesktopBridge } from '../../lib/desktop';
import { submitThenChangeValidation } from '../../lib/form-validation';
import { ClientNameField, validateClientName } from '../client-name-form';
import { CopyableValue } from '../copyable-value';
import { Field, FieldError, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';

export function ConnectionForm({ bridge }: { bridge: DesktopBridge }) {
  const { pending } = bridge;
  const deploy = useMutation({ mutationFn: () => bridge.deploy() });
  if (pending?.state === 'reconnecting') {
    return (
      <section className="grid max-w-xl gap-4">
        <h2 className="font-semibold text-xl">Reconnect to your cloud instance</h2>
        <p>Sign in with your passkey in your browser, then approve this computer.</p>
        <PairingForm bridge={bridge} origin={pending.origin} />
      </section>
    );
  }
  if (pending?.state === 'pairing') {
    return (
      <section className="grid max-w-xl gap-4">
        <h2 className="font-semibold text-xl">Finish connecting to your cloud instance</h2>
        <p>
          Your workspace is ready. Register your first passkey in the browser, then approve this
          computer. After verification, the app will use the cloud directly.
        </p>
        <CopyableValue label="Setup code for your new instance" value={pending.setupCode} />
        <p className="text-muted-foreground text-sm">
          Use this setup code only on {pending.origin}. Never share it.
        </p>
        <PairingForm bridge={bridge} origin={pending.origin} />
      </section>
    );
  }
  return (
    <section className="grid max-w-xl gap-4">
      {pending && <h2 className="font-semibold text-xl">Resume deployment</h2>}
      <p>
        {pending
          ? 'Local edits are paused. Sign in with the account you used to start this deployment.'
          : 'Move to the cloud to bring your context anywhere you want.'}
      </p>
      <Button
        className="justify-self-start"
        disabled={deploy.isPending}
        onClick={() => deploy.mutate()}
      >
        {deploy.isPending
          ? 'Deploying…'
          : pending
            ? 'Resume deployment'
            : 'Deploy your private Context Use cloud'}{' '}
        <ArrowUpRight />
      </Button>
      {(deploy.error || pending?.error) && (
        <FieldError>{deploy.error?.message ?? pending?.error}</FieldError>
      )}
      {!pending && !deploy.isPending && <ExistingInstance bridge={bridge} />}
    </section>
  );
}

function ExistingInstance({ bridge }: { bridge: DesktopBridge }) {
  const { data: empty, error } = useQuery({
    queryKey: ['desktop', 'workspace-empty'],
    queryFn: () => bridge.isEmpty(),
    gcTime: 0,
  });
  if (error) {
    return <FieldError>{error.message}</FieldError>;
  }
  if (!empty) {
    return null;
  }
  return (
    <>
      <h2 className="mt-6 font-semibold text-xl">Connect to an existing cloud instance</h2>
      <PairingForm bridge={bridge} />
    </>
  );
}

export function PairingForm({ bridge, origin }: { bridge: DesktopBridge; origin?: string }) {
  const connect = useMutation({ mutationFn: (address: string) => bridge.connect(address) });
  const confirm = useMutation({
    mutationFn: (input: Parameters<DesktopBridge['confirm']>[0]) => bridge.confirm(input),
  });
  const form = useForm({
    defaultValues: { origin: origin ?? '', code: '', clientName: desktopClientName },
    validationLogic: submitThenChangeValidation,
    onSubmit: ({ value }) => {
      if (connect.data) {
        confirm.mutate({ code: value.code, name: value.clientName.trim() });
      } else {
        connect.mutate(value.origin.trim());
      }
    },
  });
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="origin">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="instance">Instance URL</FieldLabel>
            <Input
              id="instance"
              type="url"
              required
              placeholder="https://context.example.com"
              value={field.state.value}
              readOnly={!!connect.data || !!origin}
              onChange={(event) => field.handleChange(event.target.value)}
            />
          </Field>
        )}
      </form.Field>
      <form.Field name="clientName" validators={{ onDynamic: validateClientName }}>
        {(field) => <ClientNameField field={field} pending={confirm.isPending} />}
      </form.Field>
      {connect.data && (
        <>
          <p className="text-sm">
            In your browser, check that the pairing code is{' '}
            <strong className="font-mono">{connect.data}</strong>, then approve this client.
          </p>
          <form.Field name="code">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="code">One-time code</FieldLabel>
                <Input
                  id="code"
                  autoComplete="off"
                  required
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
        </>
      )}
      {(connect.error || confirm.error) && (
        <FieldError>{(connect.error ?? confirm.error)?.message}</FieldError>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={connect.isPending || confirm.isPending}>
          {confirm.isPending ? 'Connecting…' : connect.data ? 'Continue' : 'Connect in browser'}
        </Button>
        {connect.data ? (
          <Button
            type="button"
            variant="ghost"
            disabled={confirm.isPending}
            onClick={() => {
              connect.reset();
              confirm.reset();
              form.reset();
            }}
          >
            Start again
          </Button>
        ) : null}
      </div>
    </form>
  );
}
