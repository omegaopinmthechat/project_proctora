import ThemePreviewPanel from "../../components/coding/ThemePreviewPanel";

export default function CodingThemePreviewPage() {
  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="space-y-2">
        <h1 className="font-headline-md text-on-surface">Code Editor Theme Preview</h1>
        <p className="font-body-md text-on-surface-variant">
          Preview Proctora Monokai Dark and accessible Bright palettes across Python 3, Java, and C++.
        </p>
      </div>
      <ThemePreviewPanel />
    </main>
  );
}
