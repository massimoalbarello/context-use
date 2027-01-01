export interface DesktopBridge {
  pending:
    | { state: 'deploying'; error?: string }
    | { state: 'pairing'; origin: string; setupCode: string }
    | { state: 'reconnecting'; origin: string }
    | null;
  isEmpty(): Promise<boolean>;
  deploy(): Promise<void>;
  connect(origin: string): Promise<string>;
  confirm(input: { code: string; name: string }): Promise<void>;
}

declare global {
  interface Window {
    contextDesktop?: DesktopBridge;
    contextAppearance?: {
      setTheme(theme: string): void;
      isLiquidGlass(): boolean;
      setLiquidGlass(enabled: boolean): Promise<void>;
    };
    contextLinkedDesktop?: boolean;
  }
}

// Only installed by the isolated preload of the local desktop window.
export const desktop = typeof window === 'undefined' ? undefined : window.contextDesktop;

export function hasDesktopAgent() {
  return Boolean(desktop || (typeof window !== 'undefined' && window.contextLinkedDesktop));
}

export function availableInWorkspace(path: string) {
  return !desktop || !/^\/app\/(syncs|records)(\/|$)/.test(path);
}
