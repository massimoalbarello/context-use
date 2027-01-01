import { Button } from '@repo/ui/button';
import { type ParsedLocation, useRouter } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

const MAX_BACK_STEPS = 20;
const PreviousLocation = createContext<ParsedLocation | undefined>(undefined);

export function WorkspaceHistory({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [paths, setPaths] = useState(() => [router.state.location]);
  useEffect(
    () =>
      router.subscribe('onResolved', ({ toLocation }) => {
        setPaths((paths) => {
          // Replacements reuse the current index. Back discards every later visit,
          // including any repeated visits to the same URL.
          const earlier = paths.filter(
            (path) => path.state.__TSR_index < toLocation.state.__TSR_index,
          );
          if (earlier.at(-1)?.href === toLocation.href) {
            earlier.pop();
          }
          return [...earlier.slice(-MAX_BACK_STEPS), toLocation];
        });
      }),
    [router],
  );
  return <PreviousLocation value={paths.at(-2)}>{children}</PreviousLocation>;
}

export function useWorkspaceBack() {
  const previous = useContext(PreviousLocation);
  const { history } = useRouter();
  if (!previous) {
    return;
  }
  return {
    previous,
    goBack() {
      const delta = previous.state.__TSR_index - history.location.state.__TSR_index;
      if (delta < 0) {
        history.go(delta);
      }
    },
  };
}

export function WorkspaceBack({ children }: { children: ReactNode }) {
  const back = useWorkspaceBack();
  if (!back) {
    return children;
  }
  return (
    <Button type="button" className="w-fit" variant="ghost" size="sm" onClick={back.goBack}>
      <ArrowLeft aria-hidden="true" />
      Back
    </Button>
  );
}
