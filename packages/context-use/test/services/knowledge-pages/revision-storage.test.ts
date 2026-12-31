import { expect, spyOn, test } from 'bun:test';
import type { SQL } from 'bun';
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

async function setupNotes(database: SQL) {
  const ownerId = 'owner';
  await database`
    insert into auth_user (id, name, email, emailVerified, createdAt, updatedAt)
    values (${ownerId}, 'Owner', 'owner@example.invalid', 1, '2026-01-01', '2026-01-01')
  `;
  const identity = { ownerId, readableId: 'notes' };
  const input = { ...identity, actor: { kind: 'owner' } as const, message: 'Save notes' };
  return { identity, input };
}

test('a short write cannot create a page and a same-size substitution cannot replace one', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const storage = createLocalStorage({ dataFolder });
      const pages = new KnowledgePagesRepository(database);
      const service = new KnowledgePagesService({ pages, storage });
      const draft = { ...input, markdown: '# Notes\n\nCafé plans.' };
      const write = storage.write.bind(storage);
      const files = () => Array.from(new Bun.Glob('**/*.md').scanSync({ cwd: dataFolder }));
      const writes = spyOn(storage, 'write');
      try {
        writes.mockImplementationOnce((...[key, file]) => write(key, file.slice(0, -1)));
        await expect(service.create(draft)).rejects.toThrow('not fully written');
        expect(await pages.find(identity)).toBeNull();
        expect(files()).toEqual([]);

        const saved = await service.create(draft);
        expect(saved).toMatchObject({
          state: 'saved',
          page: { revisionNumber: 1, markdown: draft.markdown },
        });
        const original = await service.detail(identity);
        const originalFiles = files();
        writes.mockImplementationOnce((...[key, file]) =>
          write(key, new Blob([file.slice(0, -1), '!'])),
        );
        await expect(
          service.update({
            ...input,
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

test('the page keeps one Yjs document across restarts, line edits and full saves', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const open = () =>
        new KnowledgePagesService({
          pages: new KnowledgePagesRepository(database),
          storage: createLocalStorage({ dataFolder }),
        });
      const original = '\uFEFF# Notes\n\nFirst\nKeep this.';
      const revised = original.replace('First', 'Second');
      const final = revised.replace('Second', 'Second ☕');
      const largeReplacementLength = 1_000;
      const rewritten = final.replace('Second ☕', '📌'.repeat(largeReplacementLength));
      const pageState = async () => {
        const [row] = await database<{ state: Uint8Array }[]>`
          select yjs_state as state from knowledge_page
          where owner_id = ${identity.ownerId} and readable_id = ${identity.readableId}
        `;
        return row!.state;
      };
      await open().create({ ...input, markdown: original });
      const initialState = await pageState();
      const edits = [
        {
          change: { lineEdits: [{ startLine: 3, deleteCount: 1, lines: ['Second'] }] },
          expected: revised,
        },
        { change: { markdown: final }, expected: final },
        { change: { markdown: rewritten }, expected: rewritten },
      ];
      const peer = new Doc();
      try {
        const text = peer.getText('markdown');
        applyUpdate(peer, initialState);
        expect(text.toString()).toBe(original);
        const anchor = createRelativePositionFromTypeIndex(text, original.indexOf('Keep'));
        for (const [index, { change, expected }] of edits.entries()) {
          await open().update({ ...input, expectedRevisionNumber: index + 1, ...change });
          applyUpdate(peer, await pageState());
          expect(text.toString()).toBe(expected);
          expect(createAbsolutePositionFromRelativePosition(anchor, peer)?.index).toBe(
            expected.indexOf('Keep'),
          );
        }
      } finally {
        peer.destroy();
      }

      const revisionNumber = edits.length + 1;
      await database`update knowledge_page set yjs_state = ${initialState}
        where owner_id = ${identity.ownerId} and readable_id = ${identity.readableId}`;
      await expect(
        open().update({ ...input, expectedRevisionNumber: revisionNumber, markdown: original }),
      ).rejects.toThrow('does not match the stored revision');
      expect(await open().detail(identity)).toMatchObject({ revisionNumber, markdown: rewritten });
    },
  }));

test('concurrent edits commit the winning Markdown and Yjs state together', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const pages = new KnowledgePagesRepository(database);
      const service = new KnowledgePagesService({
        pages,
        storage: createLocalStorage({ dataFolder }),
      });
      await service.create({ ...input, markdown: '# Notes\n\nOriginal' });
      const results = await Promise.all(
        ['One', 'Two'].map((line) =>
          service.update({
            ...input,
            expectedRevisionNumber: 1,
            lineEdits: [{ startLine: 3, deleteCount: 1, lines: [line] }],
          }),
        ),
      );
      expect(results).toContainEqual({ state: 'revision_conflict', currentRevisionNumber: 2 });
      const saved = results.find((result) => result.state === 'saved');
      expect(saved).toBeDefined();
      const current = await pages.findForEdit(identity);
      expect(current?.revisionNumber).toBe(2);
      const peer = new Doc();
      try {
        applyUpdate(peer, current!.yjsState!);
        expect(peer.getText('markdown').toString()).toBe(saved!.page.markdown);
      } finally {
        peer.destroy();
      }
    },
  }));
