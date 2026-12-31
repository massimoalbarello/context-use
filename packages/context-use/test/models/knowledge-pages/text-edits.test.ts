import { expect, test } from 'bun:test';
import { createPageDocument, editPageDocument } from '#backend/models/knowledge-pages/document.ts';

test('exact replacements resolve together against the original Unicode Markdown', () => {
  const markdown = '# 🗓️ Plans\r\n\r\nCafé  \r\nObsolete\nKeep this.';
  const result = editPageDocument({
    markdown,
    yjsState: createPageDocument(markdown),
    content: [
      { oldText: 'Obsolete\n', newText: '' },
      { oldText: 'Plans', newText: 'Café plans' },
      { oldText: 'Café', newText: '☕' },
    ],
  });
  expect(result).toMatchObject({ markdown: '# 🗓️ Café plans\r\n\r\n☕  \r\nKeep this.' });
});

test('missing, repeated and overlapping passages reject the whole batch', () => {
  const markdown = '# Notes\n\nbanana';
  const edit = { oldText: 'ban', newText: 'New' };
  for (const oldText of ['Ban', 'ana', 'nana']) {
    expect(
      editPageDocument({
        markdown,
        yjsState: createPageDocument(markdown),
        content: [edit, { oldText, newText: '' }],
      }),
    ).toMatchObject({ message: expect.any(String) });
  }
});

test('a concurrent merge cannot retarget a replacement to a new occurrence of the same text', () => {
  const markdown = '# Notes\n\nMonday and Friday';
  const base = { markdown, yjsState: createPageDocument(markdown) };
  const content = [{ oldText: 'Monday', newText: 'Tuesday' }];
  const pending = editPageDocument({ ...base, content });
  const moved = editPageDocument({
    ...base,
    content: [
      { oldText: 'Monday', newText: 'Wednesday' },
      { oldText: 'Friday', newText: 'Monday' },
    ],
  });
  if ('message' in pending || 'message' in moved) {
    throw new Error('Expected two independently valid changes');
  }
  expect(editPageDocument({ ...moved, content, pendingState: pending.yjsState })).toMatchObject({
    message: expect.stringContaining('Reread'),
  });
});
