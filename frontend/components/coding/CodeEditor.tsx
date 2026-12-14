"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import CodeEditorSkeleton from "./CodeEditorSkeleton";
import type { EditorBackendProps } from "./MonacoCodeEditor";

const MonacoEditorDynamic = dynamic(() => import("./MonacoCodeEditor"), {
  ssr: false,
  loading: () => <CodeEditorSkeleton theme="dark" height="100%" />,
});

const TouchEditorDynamic = dynamic(() => import("./TouchCodeMirrorEditor"), {
  ssr: false,
  loading: () => <CodeEditorSkeleton theme="dark" height="100%" />,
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
      <CodeEditorSkeleton
        theme={props.theme}
        height={props.height ?? "100%"}
        className={props.className}
      />
    );
  }

  return isTouchPrimary ? (
    <TouchEditorDynamic {...props} />
  ) : (
    <MonacoEditorDynamic {...props} />
  );
}
