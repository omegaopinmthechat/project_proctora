import {
  EDITOR_THEME_STORAGE_KEY,
  type EditorThemeMode,
} from "./constants";

export interface EditorThemePalette {
  id: "proctora-monokai-dark" | "proctora-monokai-light";
  base: "vs-dark" | "vs";
  background: string;
  foreground: string;
  comment: string;
  string: string;
  number: string;
  keyword: string;
  type: string;
  annotation: string;
  selection: string;
  lineHighlight: string;
  cursor: string;
  lineNumbers: string;
  guides: string;
}

export const MONOKAI_DARK_PALETTE: EditorThemePalette = {
  id: "proctora-monokai-dark",
  base: "vs-dark",
  background: "#272822",
  foreground: "#F8F8F2",
  comment: "#75715E",
  string: "#E6DB74",
  number: "#AE81FF",
  keyword: "#F92672",
  type: "#66D9EF",
  annotation: "#A6E22E",
  selection: "#49483E",
  lineHighlight: "#3E3D32",
  cursor: "#F8F8F0",
  lineNumbers: "#90908A",
  guides: "#464741",
};

/**
 * Approved WCAG AA (>= 4.5:1 against #FAFAF7) derived light Monokai palette (§8.2 / §11).
 */
export const MONOKAI_LIGHT_PALETTE: EditorThemePalette = {
  id: "proctora-monokai-light",
  base: "vs",
  background: "#FAFAF7",
  foreground: "#272822",
  comment: "#6D6954",
  string: "#7D6A00",
  number: "#7A4FD6",
  keyword: "#C4125D",
  type: "#0E7C9E",
  annotation: "#437800",
  selection: "#E6E4D6",
  lineHighlight: "#F0EFE6",
  cursor: "#272822",
  lineNumbers: "#6E6B5A",
  guides: "#E6E4D6",
};

export function getEditorPalette(mode: EditorThemeMode): EditorThemePalette {
  return mode === "light" ? MONOKAI_LIGHT_PALETTE : MONOKAI_DARK_PALETTE;
}

export function loadEditorTheme(): EditorThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const raw = window.localStorage.getItem(EDITOR_THEME_STORAGE_KEY);
    return raw === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function saveEditorTheme(mode: EditorThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EDITOR_THEME_STORAGE_KEY, mode);
  } catch {
    // Storage failures (private mode / quota) are ignored per §8.2 / CQ9.
  }
}

function stripHash(hex: string): string {
  return hex.startsWith("#") ? hex.slice(1) : hex;
}

export function toMonacoThemeData(palette: EditorThemePalette) {
  const comment = stripHash(palette.comment);
  const string = stripHash(palette.string);
  const number = stripHash(palette.number);
  const keyword = stripHash(palette.keyword);
  const type = stripHash(palette.type);
  const annotation = stripHash(palette.annotation);
  const foreground = stripHash(palette.foreground);

  return {
    base: palette.base,
    inherit: true,
    rules: [
      { token: "comment", foreground: comment, fontStyle: "italic" },
      { token: "string", foreground: string },
      { token: "number", foreground: number },
      { token: "keyword", foreground: keyword },
      { token: "operator", foreground: keyword },
      { token: "metatag", foreground: keyword },
      { token: "type", foreground: type, fontStyle: "italic" },
      { token: "identifier", foreground: foreground },
      { token: "delimiter", foreground: foreground },
      { token: "annotation", foreground: annotation },
      { token: "predefined", foreground: type },
    ],
    colors: {
      "editor.background": palette.background,
      "editor.foreground": palette.foreground,
      "editor.selectionBackground": palette.selection,
      "editor.lineHighlightBackground": palette.lineHighlight,
      "editorCursor.foreground": palette.cursor,
      "editorLineNumber.foreground": palette.lineNumbers,
      "editorIndentGuide.background": palette.guides,
    },
  };
}
