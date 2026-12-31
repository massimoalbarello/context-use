import { diffChars } from 'diff';
import { simpleDiffString } from 'lib0/diff';
import { applyUpdate, Doc, encodeStateAsUpdate, type Text } from 'yjs';
import { applyPageLineEdits, type PageLineEdits } from './line-edits.ts';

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

export function editPageDocument({
  markdown,
  yjsState,
  content,
}: {
  markdown: string;
  yjsState: Uint8Array | null;
  content: string | PageLineEdits;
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
    const error = doc.transact(() =>
      typeof content === 'string'
        ? replaceMarkdown({ text, markdown: content })
        : applyPageLineEdits({ text, edits: content }),
    );
    if (error) {
      return error;
    }
    return { markdown: text.toString(), yjsState: encodeStateAsUpdate(doc) };
  } finally {
    doc.destroy();
  }
}
