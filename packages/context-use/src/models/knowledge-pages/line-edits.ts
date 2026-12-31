import type { Text } from 'yjs';
import { z } from 'zod';

export const PageLineEdits = z
  .array(
    z.strictObject({
      startLine: z.number().int().positive(),
      deleteCount: z.number().int().nonnegative(),
      lines: z.array(z.string().regex(/^[^\r\n]*$/)),
    }),
  )
  .min(1);
export type PageLineEdits = z.infer<typeof PageLineEdits>;

export function pageLines(markdown: string) {
  const lines = [];
  let start = 0;
  for (const { index, 0: ending } of markdown.matchAll(/\r\n?|\n/g)) {
    lines.push({ start, text: markdown.slice(start, index), ending });
    start = index + ending.length;
  }
  if (start < markdown.length) {
    lines.push({ start, text: markdown.slice(start), ending: '' });
  }
  return lines;
}

function prepareLineEdits({ edits, lineCount }: { edits: PageLineEdits; lineCount: number }) {
  // biome-ignore lint/complexity/useMaxParams: The sort comparator takes two edits.
  const descending = edits.toSorted((a, b) => b.startLine - a.startLine);
  let nextStart = Infinity;
  for (const { startLine, deleteCount, lines: replacement } of descending) {
    if (startLine - 1 + deleteCount > lineCount) {
      return { message: `Edit at line ${startLine} exceeds the page's ${lineCount} lines.` };
    }
    if (startLine === nextStart || startLine + deleteCount > nextStart) {
      return {
        message: `Overlapping edits at lines ${startLine} and ${nextStart}. Combine them into one edit.`,
      };
    }
    if (!deleteCount && !replacement.length) {
      return { message: `Edit at line ${startLine} must insert or delete at least one line.` };
    }
    nextStart = startLine;
  }
  return descending;
}

export function applyPageLineEdits({ text, edits }: { text: Text; edits: PageLineEdits }) {
  const markdown = text.toString();
  const lines = pageLines(markdown);
  const descending = prepareLineEdits({ edits, lineCount: lines.length });
  if ('message' in descending) {
    return descending;
  }

  // Give every line a terminator during editing so deleting or appending at EOF works
  // like any other range. Restore the original final-newline convention after the batch.
  const finalNewline = lines.at(-1)?.ending;
  const defaultEnding = finalNewline || lines.at(-2)?.ending || '\n';
  if (!finalNewline) {
    text.insert(text.length, defaultEnding);
  }
  const sourceLength = text.length;
  for (const edit of descending) {
    const index = edit.startLine - 1;
    const start = lines[index]?.start ?? sourceLength;
    const end = lines[index + edit.deleteCount]?.start ?? sourceLength;
    const ending = lines[index]?.ending || defaultEnding;
    let replacement = '';
    for (const [offset, line] of edit.lines.entries()) {
      const original = offset < edit.deleteCount ? lines[index + offset] : undefined;
      replacement += line + (original?.ending || ending);
    }
    text.delete(start, end - start);
    text.insert(start, replacement);
  }
  if (!finalNewline) {
    const length = text.toString().match(/(?:\r\n?|\n)$/)?.[0].length ?? 0;
    text.delete(text.length - length, length);
  }
}
