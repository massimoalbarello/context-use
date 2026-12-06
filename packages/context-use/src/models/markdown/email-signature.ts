import type { Paragraph, Root } from 'mdast';
import { toMarkdown } from 'mdast-util-to-markdown';

const label = 'Signature';

export function emailSignatureMarkdown(text: string) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== '--');
  if (!lines.length) {
    return '';
  }
  const children: Paragraph['children'] = [
    { type: 'strong', children: [{ type: 'text', value: label }] },
  ];
  for (const line of lines) {
    children.push({ type: 'break' }, { type: 'text', value: line });
  }
  return toMarkdown({ type: 'blockquote', children: [{ type: 'paragraph', children }] }).trim();
}

// The block stays readable in Markdown exports. Only the explicitly labelled text gets small type.
export function remarkEmailSignatures() {
  return (tree: Root) => {
    for (const block of tree.children) {
      if (block.type !== 'blockquote' || block.children.length !== 1) {
        continue;
      }
      const paragraph = block.children[0];
      if (paragraph?.type !== 'paragraph') {
        continue;
      }
      const [heading, separator, ...lines] = paragraph.children;
      if (
        heading?.type === 'strong' &&
        heading.children.length === 1 &&
        heading.children[0]?.type === 'text' &&
        heading.children[0].value === label &&
        separator?.type === 'break' &&
        lines.length &&
        lines.every((node) => node.type === 'text' || node.type === 'break')
      ) {
        block.data = { hName: 'footer', hProperties: { ariaLabel: label } };
        paragraph.data = { hName: 'small' };
        paragraph.children = lines;
      }
    }
  };
}
