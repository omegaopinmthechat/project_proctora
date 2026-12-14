"use client";

import { useEffect, useRef, useState } from "react";
import CodeEditorSkeleton from "./CodeEditorSkeleton";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { tags } from "@lezer/highlight";
import type { CodeLanguage } from "../../lib/coding/constants";
import {
  MONOKAI_DARK_PALETTE,
  MONOKAI_LIGHT_PALETTE,
  type EditorThemePalette,
} from "../../lib/coding/themes";
import { recordInternalEditorCopy } from "../../lib/enforcement/editorClipboard";
import type { EditorBackendProps } from "./MonacoCodeEditor";

function buildCmLanguage(lang: CodeLanguage) {
  if (lang === "java") return java();
  if (lang === "cpp") return cpp();
  return python();
}

function buildCmTheme(palette: EditorThemePalette) {
  const highlight = HighlightStyle.define([
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: palette.comment, fontStyle: "italic" },
    { tag: [tags.string, tags.special(tags.string)], color: palette.string },
    { tag: [tags.number, tags.integer, tags.float, tags.bool, tags.null], color: palette.number },
    {
      tag: [tags.keyword, tags.operator, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.meta],
      color: palette.keyword,
    },
    { tag: [tags.typeName, tags.className, tags.standard(tags.variableName)], color: palette.type, fontStyle: "italic" },
    { tag: [tags.function(tags.variableName), tags.annotation, tags.macroName, tags.attributeName], color: palette.annotation },
    { tag: [tags.variableName, tags.propertyName, tags.punctuation, tags.bracket], color: palette.foreground },
  ]);

  const editorTheme = EditorView.theme(
    {
      "&": {
        backgroundColor: palette.background,
        color: palette.foreground,
        height: "100%",
        fontSize: "13px",
      },
      ".cm-content": {
        caretColor: palette.cursor,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        padding: "12px 0",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: palette.cursor,
      },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
        backgroundColor: `${palette.selection} !important`,
      },
      ".cm-activeLine": {
        backgroundColor: palette.lineHighlight,
      },
      ".cm-gutters": {
        backgroundColor: palette.background,
        color: palette.lineNumbers,
        border: "none",
      },
      ".cm-activeLineGutter": {
        backgroundColor: palette.lineHighlight,
        color: palette.foreground,
      },
    },
    { dark: palette.base === "vs-dark" },
  );

  return [editorTheme, syntaxHighlighting(highlight)];
}

export default function TouchCodeMirrorEditor({
  value,
  onChange,
  language,
  theme,
  readOnly = false,
  height = "100%",
  className = "",
  ariaLabel = "Code editor",
  allowShortcuts = true,
  onReadyChange,
}: EditorBackendProps) {
  const [editorReady, setEditorReady] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const readOnlyComp = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onReadyChangeRef = useRef(onReadyChange);
  const latestValueRef = useRef(value);
  const suppressRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onReadyChangeRef.current = onReadyChange;
  }, [onReadyChange]);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const palette = theme === "light" ? MONOKAI_LIGHT_PALETTE : MONOKAI_DARK_PALETTE;

    const captureCopyOrCut = () => {
      const view = viewRef.current;
      if (!view) return;
      const sel = view.state.selection.main;
      if (!sel.empty) {
        recordInternalEditorCopy(view.state.sliceDoc(sel.from, sel.to));
      }
    };
    host.addEventListener("copy", captureCopyOrCut, true);
    host.addEventListener("cut", captureCopyOrCut, true);

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: latestValueRef.current,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          indentUnit.of("    "),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          keymap.of([
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          languageComp.current.of(buildCmLanguage(language)),
          themeComp.current.of(buildCmTheme(palette)),
          readOnlyComp.current.of([
            EditorState.readOnly.of(readOnly),
            EditorView.editable.of(!readOnly),
          ]),
          EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressRef.current) {
              onChangeRef.current(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    const rafId = window.requestAnimationFrame(() => {
      setEditorReady(true);
      onReadyChangeRef.current?.(true);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      onReadyChangeRef.current?.(false);
      host.removeEventListener("copy", captureCopyOrCut, true);
      host.removeEventListener("cut", captureCopyOrCut, true);
      view.destroy();
      viewRef.current = null;
    };
    // Initialize once; prop updates reconfigure compartments below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      suppressRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
      suppressRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (view) {
      view.dispatch({ effects: languageComp.current.reconfigure(buildCmLanguage(language)) });
    }
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (view) {
      const palette = theme === "light" ? MONOKAI_LIGHT_PALETTE : MONOKAI_DARK_PALETTE;
      view.dispatch({ effects: themeComp.current.reconfigure(buildCmTheme(palette)) });
    }
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (view) {
      view.dispatch({
        effects: readOnlyComp.current.reconfigure([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
      });
    }
  }, [readOnly]);

  const palette = theme === "light" ? MONOKAI_LIGHT_PALETTE : MONOKAI_DARK_PALETTE;

  return (
    <div
      style={{ height, backgroundColor: palette.background }}
      className={`relative w-full overflow-hidden ${className}`}
    >
      <div
        ref={hostRef}
        {...(allowShortcuts ? { "data-allow-editor-shortcuts": "true" } : {})}
        onContextMenu={(e) => e.preventDefault()}
        style={{ height: "100%", backgroundColor: palette.background }}
        className="w-full h-full overflow-auto"
      />
      {!editorReady && (
        <div className="absolute inset-0 z-20">
          <CodeEditorSkeleton theme={theme} height="100%" />
        </div>
      )}
    </div>
  );
}
