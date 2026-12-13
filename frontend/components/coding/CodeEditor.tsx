"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { EditorBackendProps } from "./MonacoCodeEditor";

const MonacoEditorDynamic = dynamic(() => import("./MonacoCodeEditor"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-surface-container-low text-on-surface-variant font-body-sm">
      Loading code editor...
    </div>
  ),
});

const TouchEditorDynamic = dynamic(() => import("./TouchCodeMirrorEditor"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-surface-container-low text-on-surface-variant font-body-sm">
      Loading code editor...
    </div>
  ),
});

function detectTouchPrimaryDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const hasTouch = navigator.maxTouchPoints > 0;
  const coarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  return hasTouch && coarse;
}

export default function CodeEditor(props: EditorBackendProps) {
  const [isTouchPrimary, setIsTouchPrimary] = useState<boolean | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsTouchPrimary(detectTouchPrimaryDevice());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (isTouchPrimary === null) {
    return (
      <div
        style={{ height: props.height ?? "100%" }}
        className={`w-full flex items-center justify-center bg-surface-container-low text-on-surface-variant font-body-sm ${props.className ?? ""}`}
      >
        Loading code editor...
      </div>
    );
  }

  return isTouchPrimary ? (
    <TouchEditorDynamic {...props} />
  ) : (
    <MonacoEditorDynamic {...props} />
  );
}
