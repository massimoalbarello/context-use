import { expect, spyOn, test } from 'bun:test';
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
