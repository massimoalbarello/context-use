import { Button } from '@repo/ui/button';
import { ContextUseLogo } from '@repo/ui/context-use-logo';
import { ArrowRight, CodeXml } from 'lucide-react';
import { useState } from 'react';
import { applicationOrigin } from '../../lib/application-origin';
import { useCreateApiKey } from '../../lib/hooks/use-api-keys';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { appleDevice, ShortcutCredential, shortcutOrigin } from './assets-shortcut';
import { CreateSyncForm } from './create-sync-form';
import { SyncCredential } from './sync-credential';

const choices = {
  shortcut: {
    title: 'Context Use Assets',
    icon: ContextUseLogo,
    description:
      'Share photos, screenshots and files from your iPhone, iPad or Mac. Add a title and an optional description.',
    method: 'Apple Shortcuts',
    credential: ShortcutCredential,
  },
  custom: {
    title: 'Custom sync',
    icon: CodeXml,
    description:
      'Send records and assets to Context Use from your own scripts, apps and automations.',
    method: 'API key',
    credential: SyncCredential,
  },
};

export function AddApiSync({ setup, onDone }: { setup: keyof typeof choices; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const { title, icon: Icon, description, method } = choices[setup];
  return (
    <>
      <button
        data-slot="card"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-w-0 cursor-pointer flex-col gap-4 rounded-xl border p-6 text-left transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-ring"
      >
        <span className="flex w-full items-center justify-between gap-3">
          <span className="flex items-center gap-3 font-semibold text-lg">
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            {title}
          </span>
          <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </span>
        <span className="flex-1 text-muted-foreground text-sm">{description}</span>
        <span className="flex flex-wrap gap-2">
          <Badge variant="secondary">{method}</Badge>
          <Badge variant="outline">On demand</Badge>
        </span>
      </button>
      {open && (
        <Setup
          setup={setup}
          onCancel={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            onDone();
          }}
        />
      )}
    </>
  );
}

function Setup({
  setup,
  onCancel,
  onDone,
}: {
  setup: keyof typeof choices;
  onCancel: () => void;
  onDone: () => void;
}) {
  const create = useCreateApiKey();
  const origin = applicationOrigin();
  const { title, credential: Credential } = choices[setup];
  const shortcut = setup === 'shortcut';
  const { local, supported } = shortcutOrigin(origin);
  return (
    <Dialog
      open
      disablePointerDismissal={!!create.data}
      onOpenChange={(open) => {
        if (!open && !create.isPending) {
          if (create.data) {
            onDone();
          } else {
            onCancel();
          }
        }
      }}
    >
      <DialogContent>
        <DialogTitle className="[overflow-wrap:anywhere]">
          {create.data ? `Set up ${create.data.key.name}` : title}
        </DialogTitle>
        {shortcut && !supported ? (
          <>
            <p role="alert">Open this dashboard at its HTTPS domain to set up the shortcut.</p>
            <Button variant="outline" onClick={onCancel}>
              Close
            </Button>
          </>
        ) : create.data ? (
          <Credential apiKey={create.data.apiKey} onDone={onDone} />
        ) : (
          <>
            <p className="text-muted-foreground text-sm leading-relaxed">
              This creates an API key that can upload assets and save records to{' '}
              <strong className="break-all text-foreground">{origin}</strong>. The sync name is the
              default record provider.
            </p>
            {shortcut && local && (
              <p className="text-muted-foreground text-sm">
                This address only works on this computer. For your phone, open the dashboard at its
                HTTPS address.
              </p>
            )}
            <CreateSyncForm
              defaultName={shortcut ? `${appleDevice() ?? 'Apple Shortcuts'} · Assets` : ''}
              pending={create.isPending}
              error={create.error}
              onSubmit={(name) => create.mutate({ name })}
              onCancel={onCancel}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
