import { MAX_CLIENT_NAME_LENGTH } from '@context-use/context-use/client';
import { cn } from '@repo/ui/class-names';
import { useForm } from '@tanstack/react-form';
import { type ReactNode, useId } from 'react';
import { submitThenChangeValidation } from '../lib/form-validation';
import { Field, FieldDescription, FieldError, FieldLabel } from './ui/field';
import { Input } from './ui/input';

export function validateClientName({ value }: { value: string }): string | undefined {
  const length = value.trim().length;
  if (length === 0) {
    return 'Enter a name for this client.';
  }
  if (length > MAX_CLIENT_NAME_LENGTH) {
    return `Use ${MAX_CLIENT_NAME_LENGTH} characters or fewer.`;
  }
}

export function ClientNameField({
  field,
  pending,
  description,
}: {
  field: {
    name: string;
    state: { value: string; meta: { errors: (string | undefined)[] } };
    handleBlur: () => void;
    handleChange: (value: string) => void;
  };
  pending: boolean;
  description?: string;
}) {
  const nameInputId = useId();
  return (
    <Field data-invalid={field.state.meta.errors.length > 0}>
      <FieldLabel htmlFor={nameInputId}>Client name</FieldLabel>
      <Input
        id={nameInputId}
        name={field.name}
        disabled={pending}
        autoComplete="off"
        value={field.state.value}
        maxLength={MAX_CLIENT_NAME_LENGTH}
        onBlur={field.handleBlur}
        onChange={(event) => field.handleChange(event.target.value)}
        aria-invalid={field.state.meta.errors.length > 0}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{field.state.meta.errors[0]}</FieldError>
    </Field>
  );
}

export function ClientNameForm({
  className,
  initialName,
  pending,
  error,
  children,
  description,
  onSubmit,
}: {
  className?: string;
  initialName: string;
  pending: boolean;
  error: Error | null;
  children: ReactNode;
  description?: string;
  onSubmit: (name: string) => void;
}) {
  const form = useForm({
    defaultValues: { name: initialName },
    validationLogic: submitThenChangeValidation,
    onSubmit: ({ value }) => onSubmit(value.name.trim()),
  });

  return (
    <form
      className={cn('grid gap-4', className)}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="name" validators={{ onDynamic: validateClientName }}>
        {(field) => <ClientNameField field={field} pending={pending} description={description} />}
      </form.Field>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      {error && <FieldError className="col-span-full">{error.message}</FieldError>}
    </form>
  );
}
