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

test('the page keeps one Yjs document across restarts, text edits and full saves', () =>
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
          change: { edits: [{ oldText: 'First', newText: 'Second' }] },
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

test('independent edits merge while competing replacements cannot overwrite each other', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const pages = new KnowledgePagesRepository(database);
      const service = new KnowledgePagesService({
        pages,
        storage: createLocalStorage({ dataFolder }),
      });
      const markdown = '# Notes\n\nMonday is open. Friday is booked.';
      await service.create({ ...input, markdown });
      const edit = (change: { oldText: string; newText: string }) =>
        service.update({ ...input, edits: [change] });
      const independent = await Promise.all([
        edit({ oldText: 'Monday', newText: 'Wednesday' }),
        edit({ oldText: 'booked', newText: 'open' }),
      ]);
      expect(independent.map((result) => result.state)).toEqual(['saved', 'saved']);
      expect(await service.detail(identity)).toMatchObject({
        markdown: '# Notes\n\nWednesday is open. Friday is open.',
        revisionNumber: 3,
      });
      const results = await Promise.all(
        ['Thursday', 'Saturday'].map((newText) => edit({ oldText: 'Friday', newText })),
      );
      expect(results.find((result) => result.state === 'invalid_update')).toMatchObject({
        message: expect.stringContaining('Reread'),
      });
      const saved = results.find((result) => result.state === 'saved');
      expect(saved).toBeDefined();
      const current = await pages.findForEdit(identity);
      expect(current).toMatchObject({ revisionNumber: 4 });
      const peer = new Doc();
      try {
        applyUpdate(peer, current!.yjsState!);
        expect(peer.getText('markdown').toString()).toBe(saved!.page.markdown);
      } finally {
        peer.destroy();
      }
    },
  }));

test('a concurrent time coverage change blocks a conflicting date and its text edits together', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const storage = createLocalStorage({ dataFolder });
      const service = new KnowledgePagesService({
        pages: new KnowledgePagesRepository(database),
        storage,
      });
      await service.create({ ...input, markdown: '# Notes\n\nMonday in Paris.' });
      const write = storage.write.bind(storage);
      const writes = spyOn(storage, 'write');
      try {
        writes.mockImplementationOnce(async (...args) => {
          const concurrent = await service.update({
            ...input,
            edits: [{ oldText: 'Paris', newText: 'Rome' }],
            temporalCoverage: '2026',
          });
          expect(concurrent.state).toBe('saved');
          return write(...args);
        });
        expect(
          await service.update({
            ...input,
            edits: [{ oldText: 'Monday', newText: 'Friday' }],
            temporalCoverage: '2027',
          }),
        ).toMatchObject({
          state: 'invalid_update',
          message: expect.stringContaining('Time coverage'),
        });
        expect(await service.detail(identity)).toMatchObject({
          markdown: '# Notes\n\nMonday in Rome.',
          temporalCoverage: '2026',
          revisionNumber: 2,
        });
      } finally {
        writes.mockRestore();
      }
    },
  }));

test('first edits of a legacy page share one document and cannot retarget moved text', () =>
  withRecordTestDatabase({
    run: async ({ database, dataFolder }) => {
      const { identity, input } = await setupNotes(database);
      const pages = new KnowledgePagesRepository(database);
      const storage = createLocalStorage({ dataFolder });
      const service = new KnowledgePagesService({ pages, storage });
      await service.create({ ...input, markdown: '# Notes\n\nMonday and Friday' });
      const original = (await pages.findForEdit(identity))!;
      const competingInitialization = {
        ownerId: identity.ownerId,
        pageId: original.id,
        currentRevisionId: original.currentRevisionId,
        yjsState: original.yjsState!,
      };
      await database`update knowledge_page set yjs_state = null
        where owner_id = ${identity.ownerId} and readable_id = ${identity.readableId}`;
      const write = storage.write.bind(storage);
      const writes = spyOn(storage, 'write');
      try {
        writes.mockImplementationOnce(async (...args) => {
          const initialized = (await pages.findForEdit(identity))!;
          expect(initialized.yjsState).toBeInstanceOf(Uint8Array);
          expect(initialized.revisionNumber).toBe(original.revisionNumber);
          expect(await pages.initializePageDocument(competingInitialization)).toEqual(
            initialized.yjsState,
          );
          const concurrent = await service.update({
            ...input,
            edits: [
              { oldText: 'Monday', newText: 'Wednesday' },
              { oldText: 'Friday', newText: 'Monday' },
            ],
          });
          expect(concurrent.state).toBe('saved');
          return write(...args);
        });
        expect(
          await service.update({
            ...input,
            edits: [{ oldText: 'Monday', newText: 'Tuesday' }],
          }),
        ).toMatchObject({ state: 'invalid_update', message: expect.stringContaining('Reread') });
        expect(await service.detail(identity)).toMatchObject({
          markdown: '# Notes\n\nWednesday and Monday',
          revisionNumber: 2,
        });
        expect(await pages.initializePageDocument(competingInitialization)).toBeNull();
      } finally {
        writes.mockRestore();
      }
    },
  }));
