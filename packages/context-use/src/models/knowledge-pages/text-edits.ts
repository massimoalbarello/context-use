import { z } from 'zod';

export const PageTextEdits = z
  .array(z.strictObject({ oldText: z.string().min(1), newText: z.string() }))
  .min(1);
export type PageTextEdits = z.infer<typeof PageTextEdits>;

// Every match refers to the same snapshot, including when a replacement contains another target.
export function locatePageEdits({ markdown, edits }: { markdown: string; edits: PageTextEdits }) {
  const matches = [];
  for (const [index, { oldText, newText }] of edits.entries()) {
    const start = markdown.indexOf(oldText);
    if (start < 0) {
      return {
        message: `Edit ${index + 1} could not find oldText. Reread the page and use its exact Markdown.`,
      };
    }
    if (markdown.indexOf(oldText, start + 1) !== -1) {
      return {
        message: `Edit ${index + 1} matches more than once. Include more surrounding text in oldText and preserve it in newText.`,
      };
    }
    matches.push({ start, end: start + oldText.length, oldText, newText });
  }

  // biome-ignore lint/complexity/useMaxParams: The sort comparator takes two matches.
  matches.sort((a, b) => b.start - a.start);
  let nextStart = markdown.length;
  for (const match of matches) {
    if (match.end > nextStart) {
      return { message: 'Edits overlap. Combine overlapping passages into one replacement.' };
    }
    nextStart = match.start;
  }
  return matches;
}
