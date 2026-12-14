"use client";

import { useEffect, useRef, useState } from "react";
import type * as MonacoNs from "monaco-editor/editor";
import CodeEditorSkeleton from "./CodeEditorSkeleton";
import type { CodeLanguage, EditorThemeMode } from "../../lib/coding/constants";
import {
  MONOKAI_DARK_PALETTE,
  MONOKAI_LIGHT_PALETTE,
  toMonacoThemeData,
} from "../../lib/coding/themes";
import { recordInternalEditorCopy } from "../../lib/enforcement/editorClipboard";

export interface EditorBackendProps {
  value: string;
  onChange: (nextValue: string) => void;
  language: CodeLanguage;
  theme: EditorThemeMode;
  readOnly?: boolean;
  height?: string;
  className?: string;
  ariaLabel?: string;
  allowShortcuts?: boolean;
  onReadyChange?: (ready: boolean) => void;
}

let monacoLoadPromise: Promise<typeof MonacoNs> | null = null;
let themesRegistered = false;

async function loadMonacoSelfHosted(): Promise<typeof MonacoNs> {
  if (!monacoLoadPromise) {
    monacoLoadPromise = (async () => {
      const scope = globalThis as {
        MonacoEnvironment?: { getWorker: () => Worker };
      };
      if (!scope.MonacoEnvironment) {
        scope.MonacoEnvironment = {
          getWorker: () =>
            new Worker(
              new URL("monaco-editor/editor/editor.worker.js", import.meta.url),
              { type: "module" },
            ),
        };
      }

      const [monaco] = await Promise.all([
        import("monaco-editor/editor.js"),
        import("monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget.js" as string),
        import("monaco-editor/editor/browser/coreCommands.js" as string),
        import("monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js" as string),
        import("monaco-editor/editor/contrib/clipboard/browser/clipboard.js" as string),
        import("monaco-editor/editor/contrib/comment/browser/comment.js" as string),
        import("monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo.js" as string),
        import("monaco-editor/editor/contrib/indentation/browser/indentation.js" as string),
        import("monaco-editor/editor/contrib/lineSelection/browser/lineSelection.js" as string),
        import("monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js" as string),
        import("monaco-editor/editor/contrib/snippet/browser/snippetController2.js" as string),
        import("monaco-editor/editor/contrib/suggest/browser/suggestController.js" as string),
        import("monaco-editor/editor/contrib/wordOperations/browser/wordOperations.js" as string),
        import("monaco-editor/languages/definitions/python/register.js" as string),
        import("monaco-editor/languages/definitions/java/register.js" as string),
        import("monaco-editor/languages/definitions/cpp/register.js" as string),
      ]);

      if (!themesRegistered) {
        monaco.editor.defineTheme(
          "proctora-monokai-dark",
          toMonacoThemeData(MONOKAI_DARK_PALETTE),
        );
        monaco.editor.defineTheme(
          "proctora-monokai-light",
          toMonacoThemeData(MONOKAI_LIGHT_PALETTE),
        );
        themesRegistered = true;
      }

      return monaco;
    })();
  }
  return monacoLoadPromise;
}

export default function MonacoCodeEditor({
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<MonacoNs.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof MonacoNs | null>(null);
  const onChangeRef = useRef(onChange);
  const onReadyChangeRef = useRef(onReadyChange);
  const latestValueRef = useRef(value);
  const suppressChangeRef = useRef(false);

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
    let disposed = false;
    const container = containerRef.current;
    if (!container) return;

    let changeDisposable: MonacoNs.IDisposable | null = null;

    const handleCopyOrCutCapture = () => {
      const ed = editorRef.current;
      const model = ed?.getModel();
      const selection = ed?.getSelection();
      if (model && selection && !selection.isEmpty()) {
        recordInternalEditorCopy(model.getValueInRange(selection));
      }
    };

    container.addEventListener("copy", handleCopyOrCutCapture, true);
    container.addEventListener("cut", handleCopyOrCutCapture, true);

    void loadMonacoSelfHosted().then((monaco) => {
      if (disposed || !containerRef.current) return;
      monacoRef.current = monaco;

      const themeName =
        theme === "light" ? "proctora-monokai-light" : "proctora-monokai-dark";
      monaco.editor.setTheme(themeName);

      const ed = monaco.editor.create(containerRef.current, {
        value: latestValueRef.current,
        language,
        theme: themeName,
        readOnly,
        contextmenu: false,
        minimap: { enabled: false },
        automaticLayout: true,
        lineNumbers: "on",
        tabSize: 4,
        insertSpaces: true,
        autoIndent: "full",
        autoClosingBrackets: "always",
        autoClosingQuotes: "always",
        quickSuggestions: true,
        dragAndDrop: false,
        dropIntoEditor: { enabled: false },
        scrollBeyondLastLine: false,
        fontSize: 13,
        lineHeight: 20,
        padding: { top: 12, bottom: 12 },
        ariaLabel,
      });

      editorRef.current = ed;

      changeDisposable = ed.onDidChangeModelContent(() => {
        if (suppressChangeRef.current) return;
        onChangeRef.current(ed.getValue());
      });

      setEditorReady(true);
      onReadyChangeRef.current?.(true);
    });

    return () => {
      disposed = true;
      onReadyChangeRef.current?.(false);
      container.removeEventListener("copy", handleCopyOrCutCapture, true);
      container.removeEventListener("cut", handleCopyOrCutCapture, true);
      changeDisposable?.dispose();
      editorRef.current?.dispose();
      editorRef.current = null;
    };
    // Intentionally initialize once per mount; prop updates sync via dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model) return;
    if (model.getValue() !== value) {
      suppressChangeRef.current = true;
      ed.setValue(value);
      suppressChangeRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    const monaco = monacoRef.current;
    const model = editorRef.current?.getModel();
    if (monaco && model) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  useEffect(() => {
    const monaco = monacoRef.current;
    if (monaco) {
      monaco.editor.setTheme(
        theme === "light" ? "proctora-monokai-light" : "proctora-monokai-dark",
      );
    }
  }, [theme]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly });
  }, [readOnly]);

  const bg =
    theme === "light" ? MONOKAI_LIGHT_PALETTE.background : MONOKAI_DARK_PALETTE.background;

  return (
    <div
      style={{ height, backgroundColor: bg }}
      className={`relative w-full overflow-hidden ${className}`}
    >
      <div
        ref={containerRef}
        {...(allowShortcuts ? { "data-allow-editor-shortcuts": "true" } : {})}
        onContextMenu={(e) => e.preventDefault()}
        style={{ height: "100%", backgroundColor: bg }}
        className="w-full h-full overflow-hidden"
      />
      {!editorReady && (
        <div className="absolute inset-0 z-20">
          <CodeEditorSkeleton theme={theme} height="100%" />
        </div>
      )}
    </div>
  );
}
