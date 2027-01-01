import { Button } from '@repo/ui/button';
import { applicationOrigin } from '../../lib/application-origin';
import { CopyableValue } from '../copyable-value';
import { ShortcutInstall, shortcutOrigin } from './assets-shortcut';

export function SyncCredential({ apiKey, onDone }: { apiKey: string; onDone: () => void }) {
  const origin = applicationOrigin();
  return (
    <div className="grid min-w-0 gap-5">
      <p className="text-muted-foreground text-sm">
        Copy the API key now. It won’t be shown again.
      </p>
      <CopyableValue label="API key" value={apiKey} />
      <CopyableValue label="Record endpoint" value={`${origin}/api/records`} />
      <CopyableValue label="Asset endpoint" value={`${origin}/api/assets`} />
      {shortcutOrigin(origin).supported && (
        <details>
          <summary className="cursor-pointer text-sm">Using Apple Shortcuts?</summary>
          <div className="pt-4">
            <ShortcutInstall apiKey={apiKey} />
          </div>
        </details>
      )}
      <Button className="justify-self-end" onClick={onDone}>
        I saved the key
      </Button>
    </div>
  );
}
