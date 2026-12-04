"use client";

import {
  type QuestionImportData,
  importQuestionsFile,
} from "../../../lib/import";
import type { BuilderQuestionInput } from "../../../lib/quizValidation";
import ImportDialog from "./ImportDialog";

const LETTERS = ["A", "B", "C", "D"] as const;

export default function QuestionImportDialog({
  open,
  existingQuestions,
  validatePayloadSize,
  onClose,
  onConfirm,
}: {
  open: boolean;
  existingQuestions: readonly BuilderQuestionInput[];
  validatePayloadSize: (imported: readonly BuilderQuestionInput[]) => string | null;
  onClose: () => void;
  onConfirm: (questions: BuilderQuestionInput[]) => void;
}) {
  return (
    <ImportDialog<QuestionImportData>
      open={open}
      importType="questions"
      title="Import Questions"
      description="Upload a CSV or Excel file to append validated questions to the builder for review and editing."
      confirmLabel="Append questions"
      onClose={onClose}
      onParseFile={(file) => importQuestionsFile(file, existingQuestions)}
      validateConfirm={(data) => validatePayloadSize(data.questions)}
      onConfirm={(data) => onConfirm(data.questions)}
      renderPreview={(data, warnings) => {
        const stats = [
          { label: "Questions parsed", value: data.questions.length },
          { label: "Single choice", value: data.totalSingle },
          { label: "Multi choice", value: data.totalMulti },
          { label: "Total points", value: data.totalPoints },
        ];

        return (
          <div className="space-y-4">
            {data.sheetName && (
              <div className="px-3.5 py-2 rounded-lg bg-surface-container border border-on-surface/30 font-body-sm text-xs text-on-surface-variant">
                {data.mode === "workbook"
                  ? `Workbook mode: read sheet '${data.sheetName}'.`
                  : `Single-sheet mode: read first sheet '${data.sheetName}'.`}
                {data.ignoredOtherSheets && " Other sheets were ignored."}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {stats.map((item) => (
                <div
                  key={item.label}
                  className="p-3 rounded-xl bg-surface-container border border-on-surface/30"
                >
                  <p className="font-body-sm text-[11px] text-on-surface-variant">
                    {item.label}
                  </p>
                  <p className="font-headline-sm text-xl font-bold text-on-surface">
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            {warnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-primary-fixed border-2 border-on-surface space-y-1">
                <p className="font-label-sm font-bold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]">
                    warning
                  </span>
                  Warnings ({warnings.length}) — allowed on confirm
                </p>
                <ul className="list-disc pl-5 space-y-0.5 font-body-sm text-xs text-on-surface">
                  {warnings.map((w, idx) => (
                    <li key={idx}>
                      {w.sheet ? `[${w.sheet}] ` : ""}
                      {w.row ? `Row ${w.row}: ` : ""}
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-72 overflow-auto border-2 border-on-surface rounded-xl bg-surface-container-lowest">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-surface-container-high border-b-2 border-on-surface z-10">
                  <tr>
                    <th className="px-2.5 py-2 font-bold">#</th>
                    <th className="px-2.5 py-2 font-bold">Type</th>
                    <th className="px-2.5 py-2 font-bold">Prompt</th>
                    <th className="px-2.5 py-2 font-bold">Options (A–D)</th>
                    <th className="px-2.5 py-2 font-bold">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-on-surface/15">
                  {data.questions.map((q, idx) => (
                    <tr key={q.localId} className="align-top">
                      <td className="px-2.5 py-2 font-mono font-bold text-on-surface-variant">
                        {idx + 1}
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full bg-surface-container border border-on-surface/40 font-label-sm text-[10px]">
                          {q.type === "single_choice" ? "Single" : "Multi"}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-on-surface min-w-[200px]">
                        {q.prompt}
                      </td>
                      <td className="px-2.5 py-2 space-y-0.5 min-w-[220px]">
                        {q.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`flex items-start gap-1.5 ${
                              opt.isCorrect
                                ? "text-on-surface font-bold"
                                : "text-on-surface-variant"
                            }`}
                          >
                            <span className="font-mono shrink-0">
                              {LETTERS[oIdx]}:
                            </span>
                            <span>{opt.text}</span>
                            {opt.isCorrect && (
                              <span className="px-1 rounded bg-primary-container border border-on-surface/40 text-[10px] shrink-0">
                                ✓
                              </span>
                            )}
                          </div>
                        ))}
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold">
                        {q.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}
    />
  );
}
