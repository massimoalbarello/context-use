import { Button } from '@repo/ui/button';
import { useMutation } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Layers, Monitor, Moon, Square, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';

const themeOptions = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const windowStyles = [
  { glass: false, label: 'Solid', icon: Square },
  { glass: true, label: 'Liquid Glass', icon: Layers },
];

export const Route = createFileRoute('/app/settings/appearance')({
  component: AppearanceSettings,
});

function AppearanceSettings() {
  const { theme = 'system', setTheme } = useTheme();
  const appearance = window.contextAppearance;

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-10 px-5 py-10 md:px-10 md:py-12">
      <header>
        <h1 className="font-semibold text-3xl tracking-tight">Appearance</h1>
      </header>
      <section className="grid gap-4" aria-labelledby="theme-heading">
        <div className="grid gap-1">
          <h2 id="theme-heading" className="font-semibold text-xl">
            Theme
          </h2>
          <p id="theme-description" className="text-muted-foreground text-sm">
            Choose a theme or follow your system’s appearance.
            {!appearance && ' Your choice is saved in this browser.'}
          </p>
        </div>
        <fieldset
          className="flex flex-wrap gap-1"
          aria-labelledby="theme-heading"
          aria-describedby="theme-description"
        >
          {themeOptions.map((option) => (
            <Button
              key={option.value}
              type="button"
              variant={theme === option.value ? 'secondary' : 'ghost'}
              size="sm"
              aria-pressed={theme === option.value}
              onClick={() => setTheme(option.value)}
            >
              <option.icon aria-hidden="true" />
              {option.label}
            </Button>
          ))}
        </fieldset>
      </section>
      {appearance && <WindowStyle appearance={appearance} />}
    </div>
  );
}

function WindowStyle({ appearance }: { appearance: NonNullable<Window['contextAppearance']> }) {
  const style = useMutation({
    mutationFn: (enabled: boolean) => appearance.setLiquidGlass(enabled),
    networkMode: 'always',
  });
  const glass = appearance.isLiquidGlass();
  return (
    <section className="grid gap-4" aria-labelledby="window-style-heading">
      <div className="grid gap-1">
        <h2 id="window-style-heading" className="font-semibold text-xl">
          Window style
        </h2>
        <p id="window-style-description" className="text-muted-foreground text-sm">
          Liquid Glass shows a blurred view of your desktop through the workspace.
        </p>
      </div>
      <fieldset
        className="flex flex-wrap gap-1"
        aria-labelledby="window-style-heading"
        aria-describedby="window-style-description"
        disabled={style.isPending}
      >
        {windowStyles.map((option) => (
          <Button
            key={option.label}
            type="button"
            variant={glass === option.glass ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={glass === option.glass}
            onClick={() => style.mutate(option.glass)}
          >
            <option.icon aria-hidden="true" />
            {option.label}
          </Button>
        ))}
      </fieldset>
      {glass && (
        <p data-slot="glass-accessibility-note" className="text-muted-foreground text-sm">
          Your Mac’s accessibility settings keep this window solid.
        </p>
      )}
      {style.isError && <p role="alert">Couldn’t save the window style. Try again.</p>}
    </section>
  );
}
