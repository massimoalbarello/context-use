import { expect, test } from 'bun:test';
import { editPageDocument } from '#backend/models/knowledge-pages/document.ts';
import type { PageLineEdits } from '#backend/models/knowledge-pages/line-edits.ts';

function applyPageLineEdits({ markdown, edits }: { markdown: string; edits: PageLineEdits }) {
  const result = editPageDocument({ markdown, yjsState: null, content: edits });
  return 'markdown' in result ? result.markdown : result;
}

test('unsorted edits address original lines including blanks and preserve untouched Markdown', () => {
  expect(
    applyPageLineEdits({
      markdown: '# 🗓️ Plans\r\n\r\nCafé  \r\nObsolete\nKeep this.\n',
      edits: [
        { startLine: 4, deleteCount: 1, lines: [] },
        { startLine: 1, deleteCount: 1, lines: ['# New plans', '', 'Introduction.'] },
        { startLine: 3, deleteCount: 0, lines: ['## Morning'] },
      ],
    }),
  ).toBe('# New plans\r\n\r\nIntroduction.\r\n\r\n## Morning\r\nCafé  \r\nKeep this.\n');
});

test('appending and deleting the last lines preserve the final newline convention', () => {
  for (const ending of ['\n', '\r\n', '\r']) {
    for (const tail of ['', ending]) {
      const markdown = ['# Title', '', 'Body'].join(ending) + tail;
      const appended = ['# Title', '', 'Body', '', 'New'].join(ending) + tail;
      expect(
        applyPageLineEdits({
          markdown,
          edits: [{ startLine: 4, deleteCount: 0, lines: ['', 'New'] }],
        }),
      ).toBe(appended);
      expect(
        applyPageLineEdits({
          markdown: appended,
          edits: [{ startLine: 4, deleteCount: 2, lines: [] }],
        }),
      ).toBe(markdown);
    }
  }
});

test('ambiguous and out-of-bounds batches fail as a whole', () => {
  const edit = { startLine: 2, deleteCount: 2, lines: ['Replacement'] };
  for (const invalid of [
    { startLine: 2, deleteCount: 0, lines: ['Duplicate start'] },
    { startLine: 3, deleteCount: 1, lines: [] },
    { startLine: 4, deleteCount: 1, lines: [] },
    { startLine: 5, deleteCount: 0, lines: ['Past end'] },
    { startLine: 1, deleteCount: 0, lines: [] },
  ]) {
    expect(
      applyPageLineEdits({ markdown: '# Title\n\nBody\n', edits: [edit, invalid] }),
    ).toMatchObject({ message: expect.any(String) });
  }
});
