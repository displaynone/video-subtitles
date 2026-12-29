import type { Editor } from '@tiptap/react';
import type { WordTokenAttrs } from './WordToken';

export type ExportedWordToken = {
  id: string;
  text: string;
  startMs: number | null;
  endMs: number | null;
  durationCs?: number;
  special: boolean;
  bg?: string | null;
  color?: string;
  highlight?: string | boolean;
};

export function getWordTokens(editor: Editor): ExportedWordToken[] {
  const output: ExportedWordToken[] = [];

  editor.state.doc.descendants((node) => {
    if (!node.isText || !node.text) {
      return;
    }

    const wordTokenMark = node.marks.find((mark) => mark.type.name === 'wordToken');
    if (!wordTokenMark) {
      return;
    }

    const attrs = wordTokenMark.attrs as WordTokenAttrs;
    const textStyleMark = node.marks.find((mark) => mark.type.name === 'textStyle');
    const highlightMark = node.marks.find((mark) => mark.type.name === 'highlight');

    output.push({
      id: attrs.id,
      text: node.text,
      startMs: attrs.startMs,
      endMs: attrs.endMs,
      durationCs:
        attrs.startMs != null && attrs.endMs != null && attrs.endMs > attrs.startMs
          ? Math.max(1, Math.round((attrs.endMs - attrs.startMs) / 10))
          : undefined,
      special: Boolean(attrs.special),
      bg: attrs.bg ?? null,
      color: textStyleMark?.attrs?.color,
      highlight: highlightMark?.attrs?.color ?? Boolean(highlightMark)
    });
  });

  return output;
}
