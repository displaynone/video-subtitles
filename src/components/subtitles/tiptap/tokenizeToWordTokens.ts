import type { JSONContent } from '@tiptap/react';
import type { WordTokenAttrs } from './WordToken';

let tokenCounter = 0;

function nextWordTokenId() {
  tokenCounter += 1;
  return `wt-${Date.now()}-${tokenCounter}`;
}

export type TokenSeed = Partial<WordTokenAttrs> & {
  text: string;
};

export function tokenizeToWordTokens(text: string, seedTokens: TokenSeed[] = []): JSONContent {
  const source = String(text ?? '');
  const parts = source.split(/(\s+)/).filter((part) => part.length > 0);
  const content: JSONContent[] = [];
  let wordIndex = 0;

  for (const part of parts) {
    if (/^\s+$/.test(part)) {
      content.push({ type: 'text', text: part });
      continue;
    }

    const seed = seedTokens[wordIndex];
    const attrs: WordTokenAttrs = {
      id: seed?.id || nextWordTokenId(),
      startMs: seed?.startMs ?? null,
      endMs: seed?.endMs ?? null,
      special: seed?.special ?? false,
      bg: seed?.bg ?? null
    };

    content.push({
      type: 'text',
      text: part,
      marks: [{ type: 'wordToken', attrs }]
    });

    wordIndex += 1;
  }

  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: content.length > 0 ? content : [{ type: 'text', text: '' }]
      }
    ]
  };
}
