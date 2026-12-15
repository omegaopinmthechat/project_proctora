"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api";
import { quizCreatorApi } from "../../lib/quizApi";
import type { QuizSummary } from "../../lib/types";

export function buildQrFilename(title: string, shareSlug: string): string {
  const cleanTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const cleanSlug = shareSlug.replace(/[^a-zA-Z0-9_-]/g, "") || "quiz";
  return cleanTitle ? `${cleanTitle}-${cleanSlug}-qr.png` : `quiz-${cleanSlug}-qr.png`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type LoadedQr = {
  blob: Blob;
  previewUrl: string;
};

function QuizQrDialogContent({
  quiz,
  onClose,
}: {
  quiz: QuizSummary;
  onClose: () => void;
}) {
  const [loadedQr, setLoadedQr] = useState<LoadedQr | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sharing, setSharing] = useState(false);
  const previewUrlRef = useRef<string | null>(null);

  const assignLoadedQr = useCallback((nextBlob: Blob | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (!nextBlob) {
      setLoadedQr(null);
      return;
    }
    const nextUrl = URL.createObjectURL(nextBlob);
    previewUrlRef.current = nextUrl;
    setLoadedQr({ blob: nextBlob, previewUrl: nextUrl });
  }, []);

  const fetchQr = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const nextBlob = await quizCreatorApi.getQrBlob(quiz.id);
      assignLoadedQr(nextBlob);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load QR code.");
    } finally {
      setLoading(false);
    }
  }, [assignLoadedQr, quiz.id]);

  useEffect(() => {
    let cancelled = false;

    quizCreatorApi
      .getQrBlob(quiz.id)
      .then((nextBlob) => {
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(nextBlob);
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        previewUrlRef.current = nextUrl;
        setLoadedQr({ blob: nextBlob, previewUrl: nextUrl });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Failed to load QR code.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [quiz.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/q/${quiz.shareSlug}`
      : `/q/${quiz.shareSlug}`;
  const filename = buildQrFilename(quiz.title, quiz.shareSlug);

  const showTemporaryFeedback = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === message ? "" : prev));
    }, 3000);
  };

  const handleDownload = async () => {
    try {
      const targetBlob = loadedQr?.blob ?? (await quizCreatorApi.getQrBlob(quiz.id, true));
      triggerBlobDownload(targetBlob, filename);
      showTemporaryFeedback("QR PNG downloaded.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to download QR code.");
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showTemporaryFeedback("Share link copied to clipboard.");
    } catch {
      setError(`Copy failed. Share link: ${shareUrl}`);
    }
  };

  const handleShareQr = async () => {
    if (sharing) return;
    setSharing(true);
    setError("");
    try {
      const targetBlob = loadedQr?.blob ?? (await quizCreatorApi.getQrBlob(quiz.id));
      const qrFile = new File([targetBlob], filename, { type: "image/png" });

      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const shareData: ShareData = {
          title: quiz.title,
          text: `Scan or open this link to take "${quiz.title}" on Proctora`,
          url: shareUrl,
        };
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [qrFile] })) {
          shareData.files = [qrFile];
        }
        await navigator.share(shareData);
        showTemporaryFeedback("QR shared.");
        return;
      }

      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": targetBlob }),
          ]);
          showTemporaryFeedback("QR image copied to clipboard.");
          return;
        } catch {
          // Clipboard image write is unsupported in some browsers; fall back to link copy below.
        }
      }

      await navigator.clipboard.writeText(shareUrl);
      showTemporaryFeedback("Share link copied (use Download PNG to save image).");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Could not share QR code.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quiz-qr-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/45 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-container-lowest border-2 border-on-surface rounded-2xl shadow-[6px_6px_0px_#1c1a24] max-w-md w-full p-6 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="quiz-qr-modal-title"
              className="font-headline-sm text-headline-sm text-on-surface truncate"
            >
              Quiz QR Code
            </h3>
            <p className="font-body-sm text-body-sm text-on-surface-variant truncate">
              {quiz.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR dialog"
            className="text-on-surface-variant hover:text-on-surface p-1 rounded-full cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        {quiz.status !== "published" && (
          <div className="bg-amber-100 border border-on-surface rounded-xl px-3.5 py-2.5 font-body-sm text-body-sm text-on-surface">
            This quiz is currently <strong>{quiz.status}</strong>. Publish it before sharing so takers can open the exam link.
          </div>
        )}

        <div className="flex flex-col items-center justify-center bg-surface-container border-2 border-on-surface rounded-2xl p-4 min-h-[280px]">
          {loading && (
            <div className="w-60 h-60 rounded-2xl bg-surface-container-high animate-pulse flex items-center justify-center">
              <span className="font-label-sm text-label-sm text-on-surface-variant">
                Generating QR...
              </span>
            </div>
          )}

          {!loading && error && (
            <div className="text-center flex flex-col items-center gap-3">
              <p className="font-body-sm text-body-sm text-error">{error}</p>
              <button
                type="button"
                onClick={() => void fetchQr()}
                className="px-4 py-1.5 rounded-full bg-primary text-on-primary border-2 border-on-surface font-label-sm text-label-sm cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {!loading && !error && loadedQr && (
            <Image
              src={loadedQr.previewUrl}
              alt={`QR code for ${quiz.title}`}
              width={256}
              height={256}
              unoptimized
              className="w-60 h-60 sm:w-64 sm:h-64 rounded-xl object-contain"
            />
          )}
        </div>

        <div className="flex items-center gap-2 bg-surface-container-low border border-on-surface rounded-xl px-3 py-2">
          <span className="font-mono text-xs text-on-surface-variant truncate flex-1">
            {shareUrl}
          </span>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface border border-on-surface font-label-sm text-label-sm hover:bg-surface-container-high cursor-pointer flex-shrink-0"
          >
            Copy
          </button>
        </div>

        {feedback && (
          <p className="font-label-sm text-label-sm text-primary text-center">
            {feedback}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleShareQr()}
            disabled={loading || sharing}
            className="px-4 py-2 rounded-full bg-surface-container text-on-surface border-2 border-on-surface font-label-md text-label-md hover:bg-surface-container-highest transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]">share</span>
            {sharing ? "Sharing..." : "Share QR"}
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={loading}
            className="px-4 py-2 rounded-full bg-primary text-on-primary border-2 border-on-surface shadow-[2px_2px_0px_#1c1a24] font-label-md text-label-md hover:bg-primary/90 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            Download PNG
          </button>
        </div>
      </div>
    </div>
  );
}

export default function QuizQrModal({
  quiz,
  onClose,
}: {
  quiz: QuizSummary | null;
  onClose: () => void;
}) {
  if (!quiz) return null;
  return <QuizQrDialogContent key={quiz.id} quiz={quiz} onClose={onClose} />;
}
