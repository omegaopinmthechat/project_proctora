"use client";

import { useMemo, useState } from "react";
import ConfirmDialog from "../../ui/ConfirmDialog";
import { normalizeDomainEntry, parseCsvList } from "../../../lib/quizValidation";

const PAGE_SIZE = 50;

export default function AccessListManager({
  kind,
  inputId,
  label,
  placeholder,
  rawText,
  onChangeRawText,
  onOpenImport,
}: {
  kind: "domains" | "emails";
  inputId: string;
  label: string;
  placeholder: string;
  rawText: string;
  onChangeRawText: (nextText: string) => void;
  onOpenImport: () => void;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const entries = useMemo(() => {
    const list = parseCsvList(rawText).map((item) =>
      kind === "domains" ? normalizeDomainEntry(item) : item.toLowerCase(),
    );
    return list;
  }, [kind, rawText]);

  const indexedEntries = useMemo(
    () => entries.map((value, idx) => ({ value, idx })),
    [entries],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return indexedEntries;
    return indexedEntries.filter((item) => item.value.includes(q));
  }, [indexedEntries, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const handleRemoveAt = (idxToRemove: number) => {
    const next = entries.filter((_, idx) => idx !== idxToRemove);
    onChangeRawText(next.join(", "));
  };

  const handleClearAll = () => {
    onChangeRawText("");
    setSearch("");
    setPage(1);
    setConfirmClearOpen(false);
  };

  const entityLabel = kind === "domains" ? "domains" : "emails";

  return (
    <div className="p-4 rounded-xl bg-surface-container-lowest border-2 border-on-surface/80 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="font-label-sm font-bold text-on-surface">
          {label} ({entries.length})
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-container border border-on-surface font-label-sm text-xs font-bold shadow-[2px_2px_0px_#1c1a24] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0px_#1c1a24] transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">
              upload_file
            </span>
            {kind === "domains" ? "Import domains" : "Import emails"}
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="px-2.5 py-1.5 rounded-full bg-error-container text-on-error-container border border-on-surface font-label-sm text-xs font-bold cursor-pointer"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {/* Preserved manual entry control (A2) */}
      <input
        id={inputId}
        type="text"
        value={rawText}
        onChange={(e) => {
          setPage(1);
          onChangeRawText(e.target.value);
        }}
        placeholder={placeholder}
        className="w-full px-3 py-2 bg-surface border-2 border-on-surface rounded-xl font-body-sm"
      />

      {entries.length === 0 ? (
        <p className="font-body-sm text-xs text-on-surface-variant">
          No {entityLabel} added yet. Type comma-separated values above or import
          from CSV/Excel.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="search"
              value={search}
              aria-label={`Search ${entityLabel}`}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={`Search ${entries.length} ${entityLabel}...`}
              className="px-3 py-1.5 bg-surface border border-on-surface/50 rounded-lg font-body-sm text-xs flex-1 min-w-[180px]"
            />
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5 font-label-sm text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-1 rounded border border-on-surface bg-surface-container disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span>
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2 py-1 rounded border border-on-surface bg-surface-container disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="font-body-sm text-xs text-on-surface-variant py-2">
              No matching {entityLabel} found for &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-lg bg-surface-container border border-on-surface/20">
              {pageItems.map(({ value, idx }) => {
                const isWildcard = kind === "domains" && value.startsWith("*.");
                return (
                  <span
                    key={`${value}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-lowest border border-on-surface text-xs font-mono"
                  >
                    <span>{value}</span>
                    {isWildcard && (
                      <span className="px-1.5 py-0.2 rounded-full bg-secondary-fixed text-on-secondary-fixed font-sans font-bold text-[10px] uppercase">
                        pattern
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${value}`}
                      onClick={() => handleRemoveAt(idx)}
                      className="text-on-surface-variant hover:text-red-700 font-bold leading-none cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOpen}
        title={`Clear all ${entityLabel}?`}
        description={`This removes all ${entries.length} ${entityLabel} from the unsaved builder state. Save your settings afterward to apply the change.`}
        confirmLabel={`Clear all (${entries.length})`}
        destructive
        onConfirm={handleClearAll}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
