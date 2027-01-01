import { Button, buttonVariants } from '@repo/ui/button';
import { ContextUseLogo } from '@repo/ui/context-use-logo';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import appIcon from '../../assets/apple-touch-icon.png';
import { applicationOrigin } from '../../lib/application-origin';
import { useCreateApiKey } from '../../lib/hooks/use-api-keys';
import { CreateApiKeyForm } from '../api-keys/api-key-settings';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

function appleDevice() {
  const agent = navigator.userAgent;
  if (/iPhone/.test(agent)) {
    return 'iPhone';
  }
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
    return 'iPad';
  }
  if (/Macintosh/.test(agent)) {
    return 'Mac';
  }
  return undefined;
}

export function AssetsShortcut() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        data-slot="card"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-w-0 cursor-pointer flex-col gap-4 rounded-xl border p-6 text-left transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-ring"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-3 font-semibold text-lg">
            <ContextUseLogo className="size-5" />
            Context Use Assets
          </span>
          <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
        </span>
        <span className="flex-1 text-muted-foreground text-sm">
          Share photos, screenshots and files from your iPhone, iPad or Mac. Add a title and an
          optional description.
        </span>
        <span className="flex flex-wrap gap-2">
          <Badge variant="secondary">Apple Shortcuts</Badge>
          <Badge variant="outline">On demand</Badge>
        </span>
      </button>
      {open && <AssetsSetup onClose={() => setOpen(false)} />}
    </>
  );
}

function AssetsSetup({ onClose }: { onClose: () => void }) {
  const create = useCreateApiKey();
  const origin = applicationOrigin();
  const device = appleDevice();
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const supported = /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(origin) || local;
  return (
    <Dialog
      open
      disablePointerDismissal={!!create.data}
      onOpenChange={(open) => {
        if (!open && !create.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogTitle>Set up Context Use Assets</DialogTitle>
        {!supported ? (
          <>
            <p role="alert">Open this dashboard at its HTTPS domain to set up the shortcut.</p>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </>
        ) : create.data ? (
          <ShortcutInstall
            setup={JSON.stringify({ origin, apiKey: create.data.apiKey })}
            onDone={onClose}
          />
        ) : (
          <>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Create a key for <strong className="break-all text-foreground">{origin}</strong>. The
              shortcut can upload assets and save descriptions as linked records. The key name
              appears as the record provider. Revoke access in{' '}
              <Link
                className="text-foreground underline underline-offset-4"
                to="/app/settings/api-keys"
              >
                API keys
              </Link>
              .
            </p>
            {local && (
              <p className="text-muted-foreground text-sm">
                This address only works on this computer. For your phone, open the dashboard at its
                HTTPS address.
              </p>
            )}
            <CreateApiKeyForm
              defaultName={`${device ?? 'Apple Shortcuts'} · Assets`}
              pending={create.isPending}
              error={create.error}
              onSubmit={(name) => create.mutate({ name })}
              onCancel={onClose}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ShortcutInstall({ setup, onDone }: { setup: string; onDone: () => void }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copySetup() {
    try {
      await navigator.clipboard.writeText(setup);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <div className="grid gap-5 text-sm">
      <div className="grid gap-2">
        <h3 className="font-medium">1. Copy your private setup value</h3>
        <p className="text-muted-foreground">
          It contains your instance URL and API key. Keep it private. You can’t retrieve it after
          closing this window.
        </p>
        <Button size="lg" variant="outline" onClick={copySetup}>
          {copyState === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-live="polite">
            {copyState === 'copied' ? 'Setup value copied' : 'Copy setup value'}
          </span>
        </Button>
        {copyState === 'failed' && (
          <>
            <p role="alert">Clipboard unavailable. Select and copy the setup value manually.</p>
            <Input
              aria-label="Setup value"
              value={setup}
              readOnly
              onFocus={(event) => event.currentTarget.select()}
            />
          </>
        )}
      </div>
      <div className="grid gap-2">
        <h3 className="font-medium">2. Open the download in Shortcuts</h3>
        <p className="text-muted-foreground">
          Paste the setup value when prompted, then choose Add Shortcut. Anyone who can edit your
          shortcut can see the key.
        </p>
        <a
          className={buttonVariants({ size: 'lg' })}
          href="/shortcuts/context-use.shortcut"
          download="context-use.shortcut"
        >
          <Download aria-hidden="true" />
          Download shortcut
        </a>
      </div>
      <div className="grid gap-2">
        <h3 className="font-medium">Home Screen icon (optional)</h3>
        <p className="text-muted-foreground">
          In Add to Home Screen, tap the icon, tap Choose File and select the downloaded logo.
        </p>
        <a
          className="flex w-fit items-center gap-2 underline underline-offset-4"
          href={appIcon}
          download="context-use.png"
        >
          <img alt="" className="size-6 rounded-md border" src={appIcon} />
          Download Context Use icon
        </a>
      </div>
      <Button variant="ghost" className="ml-auto" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
