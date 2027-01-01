import { Database } from 'bun:sqlite';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { conversationRepository } from './conversation.ts';
import { migrate } from './migrations.ts';

export type Account = { provider: string; clientId: string; subject: string; label: string };

export async function openClient({
  directory,
  workspaceId,
}: {
  directory: string;
  workspaceId: string;
}) {
  const path = join(directory, 'client.db');
  const db = new Database(path, { create: true, strict: true });
  try {
    const privateMode = 0o600;
    chmodSync(path, privateMode);
    await migrate({
      db,
      initialize() {
        const id = crypto.randomUUID();
        db.run('INSERT INTO device VALUES(1,?,?)', [id, id]);
      },
    });
    const device = db
      .query<{ hostId: string; keychainId: string }, []>(
        'SELECT host_id AS hostId,keychain_id AS keychainId FROM device WHERE id=1',
      )
      .get();
    if (!device) {
      throw new Error('Missing client identity.');
    }
    return {
      ...device,
      conversation: conversationRepository({ db, workspaceId }),
      accounts(provider: string) {
        return db
          .query<Account, [string]>(
            'SELECT provider,client_id AS clientId,subject,label FROM registration WHERE provider=? ORDER BY rowid DESC',
          )
          .all(provider);
      },
      save({ provider, clientId, subject, label }: Account) {
        db.run('INSERT OR REPLACE INTO registration VALUES(?,?,?,?)', [
          provider,
          clientId,
          subject,
          label,
        ]);
      },
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
