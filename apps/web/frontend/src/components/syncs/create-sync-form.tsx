import { MAX_API_KEY_NAME_LENGTH } from '@context-use/context-use/client';
import { Button } from '@repo/ui/button';
import { useForm } from '@tanstack/react-form';
import { Plus } from 'lucide-react';
import { useId } from 'react';
import { submitThenChangeValidation } from '../../lib/form-validation';
import { Field, FieldError, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';

function validateName({ value }: { value: string }): string | undefined {
  const length = value.trim().length;
  if (length === 0) {
    return 'Enter a name for this sync.';
  }
  if (length > MAX_API_KEY_NAME_LENGTH) {
    return `Use ${MAX_API_KEY_NAME_LENGTH} characters or fewer.`;
  }
}

export function CreateSyncForm({
  defaultName = '',
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  defaultName?: string;
  pending: boolean;
  error: Error | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const nameInputId = useId();
  const form = useForm({
    defaultValues: { name: defaultName },
    validationLogic: submitThenChangeValidation,
    onSubmit: ({ value }) => onSubmit(value.name.trim()),
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="name" validators={{ onDynamic: validateName }}>
        {(field) => (
          <Field data-invalid={field.state.meta.errors.length > 0}>
            <FieldLabel htmlFor={nameInputId}>Sync name</FieldLabel>
            <Input
              id={nameInputId}
              name={field.name}
              value={field.state.value}
              maxLength={MAX_API_KEY_NAME_LENGTH}
              placeholder="Engineering activity"
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
              aria-invalid={field.state.meta.errors.length > 0}
            />
            <FieldError>{field.state.meta.errors[0]}</FieldError>
          </Field>
        )}
      </form.Field>
      {error && <FieldError>{error.message}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="lg" variant="outline" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="lg" disabled={pending}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          {pending ? 'Adding…' : 'Create sync'}
        </Button>
      </div>
    </form>
  );
}
