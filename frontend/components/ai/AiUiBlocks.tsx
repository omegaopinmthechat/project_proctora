"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ApiError } from "../../lib/api";
import { quizCreatorApi } from "../../lib/quizApi";
import type { AiAction, AiQuizShareBlock, AiUiBlock } from "../../lib/aiApi";
import { buildQrFilename, triggerBlobDownload } from "../ui/QuizQrModal";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
const subscribeNoop = () => () => {};

function QuizShareBlockCard({ block }: { block: AiQuizShareBlock }) {
  const [copied, setCopied] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [error, setError] = useState("");

  const origin = useSyncExternalStore(
    subscribeNoop,
    () => (typeof window !== "undefined" ? window.location.origin : ""),
    () => "",
  );

  const shareUrl = origin ? `${origin}${block.sharePath}` : block.sharePath;
  const shareSlug = block.sharePath.replace(/^\/q\//, "");

  const handleCopy = async () => {
    setError("");
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically. Select and copy the link above.");
    }
  };

  const handleDownloadQr = async () => {
    setError("");
    setDownloadingQr(true);
    try {
      const blob = await quizCreatorApi.getQrBlob(block.quizId, true);
      triggerBlobDownload(blob, buildQrFilename(block.title, shareSlug));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to download QR code.");
    } finally {
      setDownloadingQr(false);
    }
  };

  return (
    <div className="bg-surface-container-lowest border-2 border-on-surface rounded-xl p-4 shadow-[3px_3px_0px_#1c1a24] flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-[18px] text-secondary shrink-0">
            share
          </span>
          <span className="font-label-md text-label-md text-on-surface truncate">
            Share &amp; QR Code
          </span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-emerald-100 border border-on-surface font-label-sm text-[11px] text-emerald-950 shrink-0">
          Live
        </span>
      </div>

      <div className="bg-surface-container-low border border-on-surface/25 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
        <Link
          href={block.sharePath}
          className="font-body-sm text-body-sm text-secondary hover:underline truncate"
          title={shareUrl}
        >
          {shareUrl}
        </Link>
      </div>

      {error && (
        <p className="font-body-sm text-body-sm text-error">{error}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container border-2 border-on-surface font-label-sm text-label-sm text-on-surface inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">
            {copied ? "check" : "content_copy"}
          </span>
          <span>{copied ? "Copied!" : "Copy Share Link"}</span>
        </button>

        <button
          type="button"
          disabled={downloadingQr}
          onClick={() => void handleDownloadQr()}
          className="px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-sm text-label-sm inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-[16px]">download</span>
          <span>{downloadingQr ? "Downloading…" : "Download QR"}</span>
        </button>

        <Link
          href={block.sharePath}
          className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container border-2 border-on-surface font-label-sm text-label-sm text-on-surface inline-flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all"
        >
          <span>Open Quiz</span>
          <span className="material-symbols-outlined text-[16px]">open_in_new</span>
        </Link>
      </div>
    </div>
  );
}

export function AiUiBlocks({
  blocks,
  disabled = false,
  confirmedActionIds,
  onAction,
}: {
  blocks: AiUiBlock[];
  disabled?: boolean;
  confirmedActionIds?: ReadonlySet<string>;
  onAction: (action: AiAction, displayLabel?: string) => void;
}) {
  if (!blocks.length) return null;

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, idx) => {
        if (block.type === "quiz_preview") {
          return (
            <div
              key={`preview-${idx}`}
              className="bg-surface-container-lowest border-2 border-on-surface rounded-xl overflow-hidden shadow-[3px_3px_0px_#1c1a24]"
            >
              <div className="bg-primary-container border-b-2 border-on-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined text-[18px] text-on-primary-fixed">
                    quiz
                  </span>
                  <span className="font-label-lg text-label-lg text-on-primary-fixed truncate">
                    {block.title}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {block.summary.map((pill, pIdx) => (
                    <span
                      key={pIdx}
                      className="px-2.5 py-0.5 rounded-full bg-surface-container-lowest border border-on-surface font-label-sm text-label-sm text-on-surface"
                    >
                      {pill}
                    </span>
                  ))}
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary text-on-secondary border border-on-surface font-label-sm text-label-sm">
                    MCQ
                  </span>
                </div>
              </div>

              <div className="p-4 flex flex-col gap-4 bg-surface-container-lowest">
                {block.questions.map((q) => (
                  <div
                    key={q.n}
                    className="border-2 border-on-surface/15 rounded-xl p-3.5 flex flex-col gap-2.5 bg-surface-container-low"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-label-md text-label-md text-on-surface">
                        {q.n}. {q.prompt}
                      </p>
                      <span className="px-2 py-0.5 rounded-full bg-surface-container-high border border-on-surface/20 font-label-sm text-label-sm text-on-surface-variant shrink-0">
                        {q.kind === "multi" ? "Multi Choice" : "Single Choice"}
                        {q.points ? ` · ${q.points} pt${q.points === 1 ? "" : "s"}` : ""}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
                        return (
                          <div
                            key={optIdx}
                            className={`px-3 py-2 rounded-lg flex items-center justify-between gap-2 ${
                              opt.correct
                                ? "border-2 border-on-surface bg-primary-container/40"
                                : opt.ai
                                  ? "border border-secondary bg-secondary-fixed/35"
                                  : "border border-on-surface/20 bg-surface-container-lowest"
                            }`}
                          >
                            <span className="font-body-sm text-body-sm text-on-surface">
                              <strong>{letter}.</strong> {opt.text}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {opt.ai && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-secondary-fixed border border-on-surface font-label-sm text-[10px] leading-none text-on-secondary-fixed"
                                  title="Distractor written by Quillix"
                                >
                                  AI
                                </span>
                              )}
                              {opt.correct && (
                                <span
                                  className="material-symbols-outlined text-[16px] text-on-primary-fixed"
                                  style={{ fontVariationSettings: "'FILL' 1" }}
                                  title="Correct answer"
                                >
                                  check_circle
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === "confirm") {
          const isConfirmed = Boolean(
            block.confirm.value && confirmedActionIds?.has(block.confirm.value),
          );
          return (
            <div
              key={`confirm-${idx}`}
              className="bg-surface-container-low border-2 border-on-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[2px_2px_0px_#1c1a24]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] text-secondary shrink-0">
                  save
                </span>
                <span className="font-label-md text-label-md text-on-surface">
                  {block.summary}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction(block.cancel, "Cancel")}
                  className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container border-2 border-on-surface font-label-sm text-label-sm text-on-surface transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={disabled || isConfirmed}
                  onClick={() => onAction(block.confirm, "Confirm")}
                  className={`px-4 py-1.5 rounded-full border-2 border-on-surface font-label-sm text-label-sm shadow-[2px_2px_0px_#1c1a24] transition-all ${
                    isConfirmed
                      ? "bg-emerald-600 text-white opacity-70 cursor-not-allowed"
                      : "bg-secondary text-on-secondary hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  }`}
                >
                  {isConfirmed ? "Confirmed" : "Confirm"}
                </button>
              </div>
            </div>
          );
        }

        if (block.type === "quick_replies") {
          return (
            <div key={`qr-${idx}`} className="flex flex-wrap items-center gap-2">
              {block.options.map((opt, optIdx) => (
                <button
                  key={optIdx}
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction(opt.action, opt.label)}
                  className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest hover:bg-primary-container border-2 border-on-surface font-label-sm text-label-sm text-on-surface flex items-center gap-1.5 shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-[15px] text-secondary">
                    bolt
                  </span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          );
        }

        if (block.type === "quiz_list") {
          return (
            <div
              key={`list-${idx}`}
              className="bg-surface-container-lowest border-2 border-on-surface rounded-xl overflow-hidden shadow-[3px_3px_0px_#1c1a24] divide-y divide-on-surface/15"
            >
              {block.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onAction(item.action, item.title)}
                  className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-primary-container/35 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="font-label-md text-label-md text-on-surface truncate">
                    {item.title}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-full bg-surface-container border border-on-surface/30 font-label-sm text-label-sm text-on-surface-variant capitalize">
                      {item.status}
                    </span>
                    <span className="material-symbols-outlined text-[18px] text-secondary">
                      arrow_forward
                    </span>
                  </div>
                </button>
              ))}
            </div>
          );
        }

        if (
          block.type === "quiz_share" &&
          block.sharePath.startsWith("/") &&
          !block.sharePath.startsWith("//")
        ) {
          return <QuizShareBlockCard key={`share-${idx}`} block={block} />;
        }

        if (block.type === "link" && block.path.startsWith("/") && !block.path.startsWith("//")) {
          return (
            <div key={`link-${idx}`} className="flex">
              <Link
                href={block.path}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-container text-on-primary-fixed border-2 border-on-surface font-label-sm text-label-sm shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all"
              >
                <span>{block.label}</span>
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
              </Link>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
