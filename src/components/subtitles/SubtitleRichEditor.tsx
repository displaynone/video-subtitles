import { useEffect, useMemo, useRef, useState } from 'react';
import { BubbleMenu, EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { WordToken, type WordTokenAttrs } from './tiptap/WordToken';
import { getWordTokens, type ExportedWordToken } from './tiptap/getWordTokens';
import { tokenizeToWordTokens, type TokenSeed } from './tiptap/tokenizeToWordTokens';

type TimedWord = {
  word: string;
  durationCs: number;
  bg?: string | null;
};

export type SubtitleRichEditorChange = {
  html: string;
  json: JSONContent;
  wordTokens: ExportedWordToken[];
  text: string;
};

type SubtitleRichEditorProps = {
  value: string;
  timedWords?: TimedWord[];
  onChange: (payload: SubtitleRichEditorChange) => void;
  onSplitAtWord?: (splitWordIndex: number) => void;
};

type SelectedTokenRange = {
  index: number;
  from: number;
  to: number;
  attrs: WordTokenAttrs;
};

const DEBUG_MODE = true;

function buildSeedFromTimedWords(words: TimedWord[]): TokenSeed[] {
  let cursorMs = 0;
  return words.map((word, index) => {
    const durationMs = Math.max(0, Math.round(word.durationCs * 10));
    const startMs = cursorMs;
    const endMs = cursorMs + durationMs;
    cursorMs = endMs;

    return {
      id: `timed-${index}-${Date.now()}`,
      text: word.word,
      startMs,
      endMs,
      special: false,
      bg: word.bg ?? null
    };
  });
}

function buildInitialContent(value: string, timedWords: TimedWord[] | undefined): JSONContent {
  const hasTimedWords = Array.isArray(timedWords) && timedWords.length > 0;
  if (hasTimedWords) {
    const timedText = timedWords.map((item) => item.word).join(' ');
    return tokenizeToWordTokens(timedText, buildSeedFromTimedWords(timedWords));
  }

  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: value ?? '' }]
      }
    ]
  };
}

function getSelectedWordTokenRanges(editor: Editor): SelectedTokenRange[] {
  const ranges: SelectedTokenRange[] = [];
  const { from, to } = editor.state.selection;
  const hasSelection = from !== to;
  let tokenIndex = 0;

  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) {
      return;
    }

    const mark = node.marks.find((item) => item.type.name === 'wordToken');
    if (!mark) {
      return;
    }

    const nodeFrom = pos;
    const nodeTo = pos + node.nodeSize;
    const intersectsSelection = hasSelection
      ? nodeTo > from && nodeFrom < to
      : from >= nodeFrom && from <= nodeTo;

    if (!intersectsSelection) {
      tokenIndex += 1;
      return;
    }

    ranges.push({
      index: tokenIndex,
      from: nodeFrom,
      to: nodeTo,
      attrs: mark.attrs as WordTokenAttrs
    });

    tokenIndex += 1;
  });

  return ranges;
}

function getSplitIndexFromSelection(editor: Editor): number {
  const ranges = getSelectedWordTokenRanges(editor);
  if (ranges.length === 0) {
    return -1;
  }

  return ranges[0].index + 1;
}

export function SubtitleRichEditor({
  value,
  timedWords,
  onChange,
  onSplitAtWord
}: SubtitleRichEditorProps) {
  const [showDebug, setShowDebug] = useState(false);
  const [debugPayload, setDebugPayload] = useState<SubtitleRichEditorChange | null>(null);
  const [importJson, setImportJson] = useState('');

  const externalSignature = useMemo(
    () => JSON.stringify({ value, timedWords: timedWords ?? [] }),
    [value, timedWords]
  );
  const externalRef = useRef(externalSignature);

  const editor = useEditor({
    extensions: [StarterKit, WordToken],
    content: buildInitialContent(value, timedWords),
    editorProps: {
      attributes: {
        class: 'subtitle-rich-editor__input'
      }
    },
    onUpdate: ({ editor: nextEditor }) => {
      const payload: SubtitleRichEditorChange = {
        html: nextEditor.getHTML(),
        json: nextEditor.getJSON(),
        text: nextEditor.getText({ blockSeparator: '\n' }),
        wordTokens: getWordTokens(nextEditor)
      };
      onChange(payload);
      if (showDebug) {
        setDebugPayload(payload);
      }
    }
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    const currentText = editor.getText({ blockSeparator: '\n' });
    if (editor.isFocused || (currentText === value && externalRef.current === externalSignature)) {
      return;
    }

    editor.commands.setContent(buildInitialContent(value, timedWords), false);
    externalRef.current = externalSignature;
  }, [editor, value, timedWords, externalSignature]);

  const selectedRanges = editor ? getSelectedWordTokenRanges(editor) : [];
  const primaryToken = selectedRanges.length > 0 ? selectedRanges[0].attrs : null;
  const tokenDurationCs =
    primaryToken?.startMs != null && primaryToken?.endMs != null
      ? Math.max(0, Math.round((primaryToken.endMs - primaryToken.startMs) / 10))
      : null;

  const handleExportDebug = () => {
    if (!editor) {
      return;
    }
    setDebugPayload({
      html: editor.getHTML(),
      json: editor.getJSON(),
      text: editor.getText({ blockSeparator: '\n' }),
      wordTokens: getWordTokens(editor)
    });
  };

  const handleImportJson = () => {
    if (!editor) {
      return;
    }

    try {
      const parsed = JSON.parse(importJson) as JSONContent;
      editor.commands.setContent(parsed, true);
    } catch {
      // keep silent for debug-only feature
    }
  };

  if (!editor) {
    return null;
  }

  return (
    <div className="subtitle-rich-editor rounded-md border border-base-300 bg-base-100 p-2">
      <div className="mb-2 flex flex-wrap gap-2" />

      <BubbleMenu
        editor={editor}
        shouldShow={({ editor: currentEditor, state }) => {
          const { from, to } = state.selection;
          if (!currentEditor.isFocused) {
            return false;
          }
          if (from !== to) {
            return true;
          }
          return getSelectedWordTokenRanges(currentEditor).length > 0;
        }}
        className="subtitle-rich-editor__bubble"
      >
        <div className="subtitle-rich-editor__bubble-panel flex items-center gap-2 rounded-md border border-base-300 p-2 shadow">
          <span className="text-xs font-bold">
            {tokenDurationCs != null ? `${tokenDurationCs} cs` : '-- cs'}
          </span>
        </div>
      </BubbleMenu>

      <EditorContent
        editor={editor}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && onSplitAtWord) {
            event.preventDefault();
            const splitIndex = getSplitIndexFromSelection(editor);
            if (splitIndex > 0) {
              onSplitAtWord(splitIndex);
            }
          }
        }}
      />

      {DEBUG_MODE && showDebug ? (
        <div className="mt-3 space-y-2">
          <div className="flex gap-2">
            <button type="button" className="btn btn-xs" onClick={handleExportDebug}>
              Exportar JSON
            </button>
          </div>
          {debugPayload ? (
            <pre className="max-h-56 overflow-auto rounded-md border border-base-300 bg-base-200 p-2 text-xs whitespace-pre-wrap">
              {JSON.stringify(debugPayload, null, 2)}
            </pre>
          ) : null}
          <div className="space-y-1">
            <label className="text-xs font-semibold">Importar JSON</label>
            <textarea
              className="textarea textarea-bordered h-24 w-full text-xs"
              value={importJson}
              onChange={(event) => setImportJson(event.currentTarget.value)}
            />
            <button type="button" className="btn btn-xs" onClick={handleImportJson}>
              Importar
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
