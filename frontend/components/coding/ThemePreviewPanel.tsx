"use client";

import { useEffect, useState } from "react";
import {
  CODE_LANGUAGES,
  CODE_LANGUAGE_LABELS,
  type CodeLanguage,
  type EditorThemeMode,
} from "../../lib/coding/constants";
import { THEME_PREVIEW_SNIPPETS } from "../../lib/coding/templates";
import { loadEditorTheme, saveEditorTheme } from "../../lib/coding/themes";
import CodeEditor from "./CodeEditor";

export default function ThemePreviewPanel() {
  const [theme, setTheme] = useState<EditorThemeMode>("dark");
  const [language, setLanguage] = useState<CodeLanguage>("python");
  const [snippets, setSnippets] = useState<Record<CodeLanguage, string>>(() => ({
    ...THEME_PREVIEW_SNIPPETS,
  }));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTheme(loadEditorTheme());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleToggleTheme = (nextTheme: EditorThemeMode) => {
    setTheme(nextTheme);
    saveEditorTheme(nextTheme);
  };

  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-outline-variant bg-surface-container-low">
        <div className="flex flex-wrap items-center gap-2">
          {CODE_LANGUAGES.map((lang) => {
            const active = language === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => setLanguage(lang)}
                className={`px-3 py-1.5 rounded-lg font-label-md text-xs transition-colors border ${
                  active
                    ? "bg-primary-container text-on-primary-container border-primary/40"
                    : "bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container"
                }`}
              >
                {CODE_LANGUAGE_LABELS[lang]}
              </button>
            );
          })}
          <span className="font-body-sm text-xs text-on-surface-variant ml-2">
            Java: keep the class named <code>Main</code>.
          </span>
        </div>

        <div className="inline-flex rounded-lg border border-outline-variant bg-surface-container-lowest p-0.5">
          <button
            type="button"
            onClick={() => handleToggleTheme("dark")}
            aria-pressed={theme === "dark"}
            className={`px-3 py-1 rounded-md font-label-md text-xs transition-colors ${
              theme === "dark"
                ? "bg-on-surface text-surface"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Dark
          </button>
          <button
            type="button"
            onClick={() => handleToggleTheme("light")}
            aria-pressed={theme === "light"}
            className={`px-3 py-1 rounded-md font-label-md text-xs transition-colors ${
              theme === "light"
                ? "bg-primary-container text-on-primary-container"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Bright
          </button>
        </div>
      </div>

      <CodeEditor
        value={snippets[language]}
        onChange={(next) =>
          setSnippets((prev) => ({
            ...prev,
            [language]: next,
          }))
        }
        language={language}
        theme={theme}
        height="340px"
        ariaLabel={`${CODE_LANGUAGE_LABELS[language]} preview editor`}
      />
    </section>
  );
}
