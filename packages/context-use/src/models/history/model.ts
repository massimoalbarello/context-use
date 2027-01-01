import type { HistoryEvent } from './event.ts';

export const MAX_CHANGE_MESSAGE_LENGTH = 280;

export function builtInAgentName(providerName: string) {
  return `${providerName} · Context Use Agent` as const;
}

export type BuiltInAgentName = ReturnType<typeof builtInAgentName>;

export type ChangeContext = { clientName: string | null; message: string };

export type ResourceChange = HistoryEvent & {
  sequence: number;
  readableId: string;
  name: string;
  message: string;
  clientName: string | null;
  details: string[];
  pageRevisionNumber: number | null;
  createdAt: string;
  available: boolean;
};

export function changedText({
  label,
  before,
  after,
}: {
  label: string;
  before: string | null;
  after: string | null;
}): string[] {
  return before === after
    ? []
    : [`${label}: ${before ? `“${before}”` : 'none'} → ${after ? `“${after}”` : 'none'}`];
}
