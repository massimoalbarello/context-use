import { Button } from '@repo/ui/button';
import { applicationOrigin } from '../../lib/application-origin';
import type { ApiSync } from '../../queries/api-keys';
import { CopyableValue } from '../copyable-value';
import { ShortcutInstall, shortcutOrigin } from './assets-shortcut';

export function SyncCredential({
  sync,
  apiKey,
  onDone,
}: {
  sync: ApiSync;
  apiKey: string;
  onDone: () => void;
}) {
  const origin = applicationOrigin();
  const shortcut = <ShortcutInstall setup={JSON.stringify({ origin, apiKey })} onDone={onDone} />;
  if (sync.syncKind === 'assets-shortcut') {
    return shortcut;
  }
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
          <div className="pt-4">{shortcut}</div>
        </details>
      )}
      <Button className="justify-self-end" onClick={onDone}>
        I saved the key
      </Button>
    </div>
  );
}
