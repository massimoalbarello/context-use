import { buttonVariants } from '@repo/ui/button';
import { cn } from '@repo/ui/class-names';
import { Download } from 'lucide-react';

const release = 'https://github.com/massimoalbarello/context-use/releases/download/desktop-latest';
const macs = [
  { architecture: 'arm64', label: 'Apple silicon' },
  { architecture: 'x64', label: 'Intel' },
] as const;

export function AgentDownload() {
  return (
    <div className="grid gap-0.5">
      <p className="px-2.5 py-1.5 font-medium text-muted-foreground text-xs">
        Agent is only available in the desktop app for now.
      </p>
      {macs.map(({ architecture, label }) => (
        <a
          key={architecture}
          className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'justify-between')}
          aria-label={`Download for ${label}`}
          href={`${release}/Context-Use-macOS-${architecture}.zip`}
          rel="noreferrer"
        >
          {label}
          <Download className="size-4 text-muted-foreground" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}
