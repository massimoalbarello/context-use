import { diffChars } from 'diff';
import { simpleDiffString } from 'lib0/diff';
import { applyUpdate, Doc, encodeStateAsUpdate, type Text } from 'yjs';
import { locatePageEdits, type PageTextEdits } from './text-edits.ts';

const MAX_CHARACTER_EDITS = 512;

export function createPageDocument(markdown: string) {
  const doc = new Doc();
  try {
    doc.getText('markdown').insert(0, markdown);
    return encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}

// Keep unchanged characters addressable when an editor submits the full document.
function replaceMarkdown({ text, markdown }: { text: Text; markdown: string }) {
  const original = text.toString();
  const changes = diffChars(original, markdown, { maxEditLength: MAX_CHARACTER_EDITS });
  if (!changes) {
    // For large rewrites keep the shared prefix and suffix without a quadratic diff.
    const { index, remove, insert } = simpleDiffString(original, markdown);
    text.delete(index, remove);
    text.insert(index, insert);
    return;
  }
  let offset = 0;
  for (const change of changes) {
    if (change.removed) {
      text.delete(offset, change.value.length);
    } else {
      if (change.added) {
        text.insert(offset, change.value);
      }
      offset += change.value.length;
    }
  }
}

function applyTextEdits({
  doc,
  markdown,
  edits,
  pendingState,
}: {
  doc: Doc;
  markdown: string;
  edits: PageTextEdits;
  pendingState?: Uint8Array;
}) {
  const text = doc.getText('markdown');
  const matches = locatePageEdits({ markdown, edits });
  if ('message' in matches) {
    return matches;
  }
  if (pendingState) {
    // Yjs converges even when writers replace the same passage. Only accept a merge
    // that produces the exact requested edits and leaves all other text untouched.
    applyUpdate(doc, pendingState);
    let expected = markdown;
    for (const { start, end, newText } of matches) {
      expected = expected.slice(0, start) + newText + expected.slice(end);
    }
    if (text.toString() !== expected) {
      return {
        message: 'The target changed during this edit. Reread the page and reconcile the passage.',
      };
    }
  } else {
    doc.transact(() => {
      for (const { start, oldText, newText } of matches) {
        const change = simpleDiffString(oldText, newText);
        text.delete(start + change.index, change.remove);
        text.insert(start + change.index, change.insert);
      }
    });
  }
}

export function editPageDocument({
  markdown,
  yjsState,
  content,
  pendingState,
}: {
  markdown: string;
  yjsState: Uint8Array | null;
  content: string | PageTextEdits;
  pendingState?: Uint8Array;
}) {
  const doc = new Doc();
  try {
    const text = doc.getText('markdown');
    if (yjsState === null) {
      text.insert(0, markdown);
    } else {
      applyUpdate(doc, yjsState);
      if (text.toString() !== markdown) {
        throw new Error('Knowledge page Yjs state does not match the stored revision');
      }
    }
    if (typeof content === 'string') {
      doc.transact(() => replaceMarkdown({ text, markdown: content }));
    } else {
      const error = applyTextEdits({ doc, markdown, edits: content, pendingState });
      if (error) {
        return error;
      }
    }
    return { markdown: text.toString(), yjsState: encodeStateAsUpdate(doc) };
  } finally {
    doc.destroy();
  }
}
