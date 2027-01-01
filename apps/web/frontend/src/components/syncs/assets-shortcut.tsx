import { Button, buttonVariants } from '@repo/ui/button';
import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import appIcon from '../../assets/apple-touch-icon.png';
import { applicationOrigin } from '../../lib/application-origin';
import { Input } from '../ui/input';

export function shortcutOrigin(origin: string) {
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const supported = /^https:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(origin) || local;
  return { local, supported };
}

export function appleDevice() {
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

export function ShortcutCredential({ apiKey, onDone }: { apiKey: string; onDone: () => void }) {
  return (
    <>
      <ShortcutInstall apiKey={apiKey} />
      <Button variant="ghost" className="ml-auto" onClick={onDone}>
        Done
      </Button>
    </>
  );
}

export function ShortcutInstall({ apiKey }: { apiKey: string }) {
  const setup = JSON.stringify({ origin: applicationOrigin(), apiKey });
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
    </div>
  );
}
