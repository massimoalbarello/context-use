import type { Database } from 'bun:sqlite';
import type { ChatMessage } from './protocol.ts';

const pageSize = 100;
type Row = { id: number; role: ChatMessage['role']; text: string; addresses: string };
function message(row: Row) {
  return { ...row, addresses: JSON.parse(row.addresses) as string[] };
}

export type Conversation = ReturnType<typeof conversationRepository>;

// The workspace is the shared memory. The conversation is private working state.
export function conversationRepository({ db, workspaceId }: { db: Database; workspaceId: string }) {
  const select = 'SELECT id,role,body AS text,addresses FROM message WHERE workspace=?';
  return {
    history(before = Number.MAX_SAFE_INTEGER) {
      const rows = db
        .query<Row, [string, number, number]>(`${select} AND id < ? ORDER BY id DESC LIMIT ?`)
        .all(workspaceId, before, pageSize + 1);
      const messages = rows.slice(0, pageSize).reverse().map(message);
      return { messages, before: rows.length > pageSize ? messages[0]?.id : undefined };
    },
    context(limit: number) {
      const summary = db
        .query<{ through: number; text: string }, [string]>(
          'SELECT through_id AS through,body AS text FROM summary WHERE workspace=?',
        )
        .get(workspaceId);
      const rows = db
        .query<Row, [string, number, number]>(`${select} AND id > ? ORDER BY id LIMIT ?`)
        .all(workspaceId, summary?.through ?? 0, limit);
      return { summary, messages: rows.map(message) };
    },
    append({
      provider,
      account,
      message,
    }: {
      provider: string;
      account: string;
      message: ChatMessage;
    }) {
      db.run(
        'INSERT INTO message(workspace,provider,account,role,body,addresses) VALUES(?,?,?,?,?,?)',
        [
          workspaceId,
          provider,
          account,
          message.role,
          message.text,
          JSON.stringify(message.addresses),
        ],
      );
    },
    summarize({ through, text }: { through: number; text: string }) {
      db.run('INSERT OR REPLACE INTO summary VALUES(?,?,?)', [workspaceId, through, text]);
    },
  };
}
