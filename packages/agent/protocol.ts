import { z } from 'zod';

export const maxPromptLength = 16000;
export const commandSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('connect'),
    registration: z.number().int().nonnegative().optional(),
  }),
  z.object({ action: z.literal('disconnect'), connectionId: z.uuid() }),
  z.object({
    action: z.literal('send'),
    connectionId: z.uuid(),
    text: z.string().trim().min(1).max(maxPromptLength),
  }),
  z.object({ action: z.literal('stop') }),
  z.object({ action: z.literal('upload'), id: z.uuid() }),
]);
export type AgentCommand = z.infer<typeof commandSchema>;
export type FileRequest = { id: string; name: string };
export type ChatMessage = {
  id?: number;
  role: 'user' | 'assistant';
  text: string;
  addresses: string[];
};
export type ToolCall = { id: string; title: string };
export type AgentActivity = {
  tools: ToolCall[];
  callingTool: boolean;
  reasoningTokens: number;
};
export type AgentState = {
  account?: string;
  accounts: { label: string; registration: number }[];
  before?: number;
  connectionId: string;
  messages: ChatMessage[];
  status?: string;
  activity?: AgentActivity;
  upload?: FileRequest;
  error?: string;
};

export type HistoryPage = Pick<AgentState, 'messages' | 'before'>;
export type AgentEvent =
  | { type: 'state'; state: AgentState }
  | { type: 'delta'; text: string }
  | ({ type: 'progress'; status: string } & Pick<AgentState, 'activity' | 'upload'>)
  | { type: 'resource'; address: string; changed: boolean };
