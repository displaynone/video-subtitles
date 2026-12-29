import { Mark, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export type WordTokenAttrs = {
  id: string;
  startMs: number | null;
  endMs: number | null;
  special: boolean;
  bg: string | null;
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wordToken: {
      setWordToken: (attributes: Partial<WordTokenAttrs>) => ReturnType;
      unsetWordToken: () => ReturnType;
    };
  }
}

export const WordToken = Mark.create({
  name: 'wordToken',
  inclusive: true,

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-word-id') ?? ''
      },
      startMs: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute('data-start-ms');
          if (value == null || value === '') {
            return null;
          }
          const number = Number(value);
          return Number.isFinite(number) ? number : null;
        }
      },
      endMs: {
        default: null,
        parseHTML: (element) => {
          const value = element.getAttribute('data-end-ms');
          if (value == null || value === '') {
            return null;
          }
          const number = Number(value);
          return Number.isFinite(number) ? number : null;
        }
      },
      special: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-special') === 'true'
      },
      bg: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-bg') ?? null
      }
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-word-token]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const classes = ['word-token'];
    const hasOwnTiming = Number.isFinite(Number(HTMLAttributes.startMs)) && Number.isFinite(Number(HTMLAttributes.endMs));
    if (hasOwnTiming) {
      classes.push('word-token-timed');
    }
    if (HTMLAttributes.special) {
      classes.push('word-token-special');
    }

    const styleParts: string[] = [];
    if (HTMLAttributes.bg) {
      styleParts.push(`--word-token-bg:${String(HTMLAttributes.bg)};`);
    }

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-word-token': 'true',
        'data-word-id': HTMLAttributes.id,
        'data-start-ms': HTMLAttributes.startMs ?? '',
        'data-end-ms': HTMLAttributes.endMs ?? '',
        'data-special': HTMLAttributes.special ? 'true' : 'false',
        'data-bg': HTMLAttributes.bg ?? '',
        class: classes.join(' '),
        style: styleParts.join(' ')
      }),
      0
    ];
  },

  addCommands() {
    return {
      setWordToken:
        (attributes) =>
        ({ commands }) => {
          return commands.setMark(this.name, attributes);
        },
      unsetWordToken:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
      }
    };
  },

  addProseMirrorPlugins() {
    const key = new PluginKey('word-token-decorations');

    return [
      new Plugin({
        key,
        props: {
          decorations: (state) => {
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) {
                return;
              }

              const mark = node.marks.find((item) => item.type.name === this.name);
              if (!mark) {
                return;
              }

              const attrs = mark.attrs as WordTokenAttrs;
              const classes = ['word-token', 'word-token-decorated'];
              const attrsDecoration: Record<string, string> = {
                'data-word-token': 'true',
                'data-word-id': attrs.id ?? '',
                'data-start-ms': attrs.startMs != null ? String(attrs.startMs) : '',
                'data-end-ms': attrs.endMs != null ? String(attrs.endMs) : '',
                'data-special': attrs.special ? 'true' : 'false',
                'data-bg': attrs.bg ?? ''
              };

              if (attrs.startMs != null && attrs.endMs != null) {
                classes.push('word-token-timed');
              }
              if (attrs.special) {
                classes.push('word-token-special');
              }

              attrsDecoration.class = classes.join(' ');
              if (attrs.bg) {
                attrsDecoration.style = `--word-token-bg:${attrs.bg};`;
              }

              decorations.push(
                Decoration.inline(pos, pos + node.nodeSize, attrsDecoration)
              );
            });

            return DecorationSet.create(state.doc, decorations);
          }
        }
      })
    ];
  }
});
