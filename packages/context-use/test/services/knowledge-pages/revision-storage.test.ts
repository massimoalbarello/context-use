import { expect, spyOn, test } from 'bun:test';
import {
  applyUpdate,
  createAbsolutePositionFromRelativePosition,
  createRelativePositionFromTypeIndex,
  Doc,
} from 'yjs';
import { createLocalStorage } from '#backend/lib/storage/client.ts';
import { KnowledgePagesRepository } from '#backend/repositories/knowledge-pages/repository.ts';
import { KnowledgePagesService } from '#backend/services/knowledge-pages/service.ts';
import { withRecordTestDatabase } from '../../repositories/records/database.ts';

test('a short write cannot create a page and a same-size substitution cannot replace one', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const ownerId = 'owner';
      await database`
        insert into auth_user (id, name, email, emailVerified, createdAt, updatedAt)
        values (${ownerId}, 'Owner', 'owner@example.invalid', 1, '2026-01-01', '2026-01-01')
      `;
      const storage = createLocalStorage({ dataFolder });
      const pages = new KnowledgePagesRepository(database);
      const service = new KnowledgePagesService({ pages, storage });
      const identity = { ownerId, readableId: 'notes' };
      const input = {
        ownerId,
        actor: { kind: 'owner' } as const,
        message: 'Save notes',
        markdown: '# Notes\n\nCafé plans.',
      };
      const write = storage.write.bind(storage);
      const files = () => Array.from(new Bun.Glob('**/*.md').scanSync({ cwd: dataFolder }));
      const writes = spyOn(storage, 'write');
      try {
        writes.mockImplementationOnce((...[key, file]) => write(key, file.slice(0, -1)));
        await expect(service.create(input)).rejects.toThrow('not fully written');
        expect(await pages.find(identity)).toBeNull();
        expect(files()).toEqual([]);

        const saved = await service.create(input);
        expect(saved).toMatchObject({
          state: 'saved',
          page: { revisionNumber: 1, markdown: input.markdown },
        });
        const original = await service.detail(identity);
        const originalFiles = files();
        writes.mockImplementationOnce((...[key, file]) =>
          write(key, new Blob([file.slice(0, -1), '!'])),
        );
        await expect(
          service.update({
            ...input,
            ...identity,
            expectedRevisionNumber: 1,
            markdown: '# Notes\n\nChanged plans.',
          }),
        ).rejects.toThrow('integrity check');
        expect(await service.detail(identity)).toEqual(original);
        expect(files()).toEqual(originalFiles);
      } finally {
        writes.mockRestore();
      }
    },
  }));

test('stored Yjs updates keep one document across restarts, line edits and full saves', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const ownerId = 'owner';
      await database`
        insert into auth_user (id, name, email, emailVerified, createdAt, updatedAt)
        values (${ownerId}, 'Owner', 'owner@example.invalid', 1, '2026-01-01', '2026-01-01')
      `;
      const open = () =>
        new KnowledgePagesService({
          pages: new KnowledgePagesRepository(database),
          storage: createLocalStorage({ dataFolder }),
        });
      const identity = { ownerId, readableId: 'notes' };
      const input = { ...identity, actor: { kind: 'owner' } as const, message: 'Save notes' };
      const original = '\uFEFF# Notes\n\nFirst\nKeep this.';
      const revised = original.replace('First', 'Second');
      const final = revised.replace('Second', 'Second ☕');
      const largeReplacementLength = 1_000;
      const rewritten = final.replace('Second ☕', '📌'.repeat(largeReplacementLength));
      await open().create({ ...input, markdown: original });
      await open().update({
        ...input,
        expectedRevisionNumber: 1,
        lineEdits: [{ startLine: 3, deleteCount: 1, lines: ['Second'] }],
      });
      await open().update({ ...input, expectedRevisionNumber: 2, markdown: final });
      await open().update({ ...input, expectedRevisionNumber: 3, markdown: rewritten });

      const states = await database<{ state: Uint8Array }[]>`
        select yjs_state as state from knowledge_page_revision
        where owner_id = ${ownerId} order by revision_number
      `;
      const snapshots = [original, revised, final, rewritten];
      expect(states).toHaveLength(snapshots.length);
      const peer = new Doc();
      try {
        const text = peer.getText('markdown');
        applyUpdate(peer, states[0]!.state);
        expect(text.toString()).toBe(original);
        const anchor = createRelativePositionFromTypeIndex(text, original.indexOf('Keep'));
        for (let index = 1; index < states.length; index++) {
          const snapshot = snapshots[index]!;
          applyUpdate(peer, states[index]!.state);
          expect(text.toString()).toBe(snapshot);
          expect(createAbsolutePositionFromRelativePosition(anchor, peer)?.index).toBe(
            snapshot.indexOf('Keep'),
          );
        }
      } finally {
        peer.destroy();
      }

      await database`update knowledge_page_revision set yjs_state = ${states[0]!.state}
        where owner_id = ${ownerId} and revision_number = ${snapshots.length}`;
      await expect(
        open().update({ ...input, expectedRevisionNumber: snapshots.length, markdown: original }),
      ).rejects.toThrow('does not match the stored revision');
      expect(await open().detail(identity)).toMatchObject({
        revisionNumber: snapshots.length,
        markdown: rewritten,
      });
    },
  }));
