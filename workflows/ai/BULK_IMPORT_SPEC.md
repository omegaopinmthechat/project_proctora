# BULK_IMPORT_SPEC.md — Import Allowed Emails, Allowed Domains & Questions from CSV / Excel

> **Audience:** the AI implementing this feature. **Authority:** law for bulk import. It is an
> **addendum to [`QUIZ_SPEC.md`](QUIZ_SPEC.md)** (and sits beside
> [`PROCTOR_SPEC.md`](PROCTOR_SPEC.md)). Where they conflict, **this file wins**, but only for
> the lines listed in §2.2. [`CLAUDE.md`](CLAUDE.md) is the map/journal. If this file conflicts
> with a `.claude/rules/` file, **stop and tell the user**.
>
> **Scope:** the quiz builder (**create and edit flows**) can import **allowed emails**,
> **allowed domains** and **questions** from `.csv`, `.xlsx` and `.xls` files. Files are
> **parsed in the browser**; **no new upload endpoint exists**. The only backend change is
> **wildcard domain support** (§8). **Not in scope:** see §10.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume.** Anything not written here or in `QUIZ_SPEC.md`: **STOP and ask the user.**
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose `Blocked by`
   open decisions (§2.3) are not `CONFIRMED` by the user.
3. **Base code is reported DONE (decision I3).** BM0 verifies this by reading the trackers in
   `QUIZ_SPEC.md` and `PROCTOR_SPEC.md`. If any module is not `DONE`, STOP and ask the user.
4. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Typecheck and lint pass with **no new errors** vs the baseline recorded in §11
      (backend `pnpm typecheck`; frontend commands from `QUIZ_SPEC.md` §8.1). Unit tests for
      the module pass.
   3. Backend endpoint changes: Postman collection updated.
   4. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**the real current date**,
      never a guessed one), tick its box, and set the module's `**Status:**` line.
   5. Add a Feature Journal entry to `CLAUDE.md`.
   6. Tell the user "Module BMn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (columns, sheet names, constants, error
   messages' meaning, file names). Changes need explicit user approval and an edit here first.
7. **Follow existing repo conventions** (`QUIZ_SPEC.md` §0.5).
8. **Reuse, don't duplicate.** The importer **must** call the builder's existing client-side
   validators (question structure, email, domain) rather than re-implementing the rules. BM0
   records where they are. If one does not exist, STOP and ask.
9. **Security invariants:**
   - The file **never leaves the browser**: no upload, no storage, no logging of cell contents
     (not to the console, not to analytics).
   - The **server remains the authority.** Everything imported is re-validated by the existing
     endpoints when the builder saves; a client-side pass is a convenience, not a guarantee.
   - No `eval`, no dynamic code from cell contents. Spreadsheet libraries must be the pinned,
     patched versions in §4.4.
   - Imported text is rendered as **plain text** everywhere (never as HTML).

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| BM0 | Discovery, baseline & amendments | — | — | `[x]` DONE — 2026-12-04 |
| BM1 | Backend: wildcard domain support | BM0 | P3 | `[x]` DONE — 2026-12-04 |
| BM2 | Import core library (pure) + unit tests | BM0 | P1, P2, P3, P4, P8, P10 | `[x]` DONE — 2026-12-04 |
| BM3 | Shared import UI shell, format guide & templates | BM2 | P6, P7, P9 | `[x]` DONE — 2026-12-04 |
| BM4 | Allowed emails/domains import + list manager (create & edit) | BM1, BM3 | P1, P2, P3, P9 | `[x]` DONE — 2026-12-04 |
| BM5 | Questions import (create & edit) | BM3 | P4, P5, P9 | `[ ]` NOT STARTED |
| BM6 | Docs sync & final audit | BM4, BM5 | — | `[ ]` NOT STARTED |

**Overall: 5 / 7 modules done.** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding). IDs `I<n>` = the user's answer to import question n.

| ID | Decision |
|---|---|
| I1 | Import is available in the **create and edit** builder flows. |
| I2 | Importable: **allowed emails, allowed domains, questions**. |
| I3 | Build **in parallel**; all earlier modules (`QUIZ_SPEC.md`, `PROCTOR_SPEC.md`) are reported **DONE** (BM0 verifies). |
| I4 | Spec file name: `BULK_IMPORT_SPEC.md`. |
| I5 | Accepted file types: **`.csv`, `.xlsx`, `.xls`**. |
| I6 | CSV delimiter is **auto-detected among comma, semicolon and tab**. Encoding is **UTF-8 only**. |
| I7 | Excel/CSV layouts: **both** (a) one workbook with fixed sheet names `Questions`, `AllowedEmails`, `AllowedDomains`, and (b) a separate file per import type with the data on the first sheet. Routing rules in P1. |
| I8 | **Parsed in the browser.** The frontend sends normal JSON through the **existing** builder save path. No multipart, no new upload endpoint. |
| I9 | Technical caps were **delegated to the AI**; chosen in §3.2 (import-time caps only, not product limits; D13 still holds). |
| I10 | The file is **discarded after parsing** (it never leaves the browser). |
| I11 | Allowed emails/domains: **both** layouts accepted (one value per row in a column, **or** a comma-separated list in one cell). The frontend **shows the recommended format** (§7.2). |
| I12 | Importing emails/domains **appends and dedupes** against the existing list. |
| I13 | An invalid email/domain entry **rejects the whole file**, with an error list. |
| I14 | Automatic cleanup: trim, lowercase, case-insensitive dedupe, strip a leading `@` from domains. **Wildcard domains are supported** (semantics in P3; this amends O7). |
| I15 | Expected list size ≤ 1,000, so **Postgres array columns stay**; no schema change. |
| I16 | After import the creator can **view the list, search it, remove one entry, and clear all**. |
| I17 | Question file columns were **delegated to the AI**; chosen in §6. |
| I18 | The correct answer is written as **letters A–D**. (Multi-choice separator: P4.) |
| I19 | `type` column is **optional; inferred when blank**. |
| I20 | Imported questions go into the **builder's question list for review and editing**, then are saved by the normal Save. (Relation to existing questions: P5.) |
| I21 | A bad question row **rejects the whole file**, with an error list showing row, column and message. (Report download: P6.) |
| I22 | Duplicate prompts: **warn, but allow.** |
| I23 | Cell content is **plain text; line breaks collapse to spaces.** |
| I24 | **Always show a parsed preview** (counts, errors, warnings) with **Confirm** and **Cancel** before anything is applied. |
| I25 | Templates in **both CSV and XLSX**, with example rows. (Placement: P7.) |

### 2.2 Amendments to existing specs (binding; BM0 applies them with a pointer "see BULK_IMPORT_SPEC.md")

| # | Location | New content |
|---|---|---|
| A1 | `QUIZ_SPEC.md` O7 and §4.4 | `allowedEmailDomains` entries may be an **exact domain** or a **wildcard pattern** per P3. Eligibility uses the single matcher defined in §8. |
| A2 | `QUIZ_SPEC.md` §6 `Settings.allowedEmailDomains` | Validation accepts exact domains and wildcard patterns (§8). Manual entry in the builder accepts them too, because it is the same field. |
| A3 | `QUIZ_SPEC.md` §8.5 (builder rules 1 and 3) | Access and Questions steps each gain an "Import from file" action per §7. |
| A4 | `QUIZ_SPEC.md` D13 | Add: "Import-time caps in BULK_IMPORT_SPEC §3.2 are client-side technical caps, not product limits." |
| A5 | `CLAUDE.md` map | Reference `BULK_IMPORT_SPEC.md`; add the frontend import library path once BM2 exists. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**, which is non-binding until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | **Entry points and file routing** (I2, I7). | Three "Import from file" actions: Access step → **Import emails**, **Import domains**; Questions step → **Import questions**. Each opens its own dialog and reads **its own type only**. **CSV:** the whole file is that type. **XLSX/XLS:** compare sheet names (trimmed, case-insensitive, exact) with `Questions`, `AllowedEmails`, `AllowedDomains`. If **any** match → *workbook mode*: the action uses its own sheet; if that sheet is missing → error "This workbook has sheets [..] but none named 'X'"; other sheets are ignored. If **none** match → *single-sheet mode*: the **first** sheet is used (the dialog says which; other sheets ignored). A three-sheet workbook is therefore uploaded once per action. (Alternative: one unified "Import everything" dialog.) | CONFIRMED |
| P2 | **List parsing rules** (I11, I13, I14). | Every non-empty cell of every data row is split on `[\s,;]+` into tokens; this one rule covers one-per-row, comma-separated-in-a-cell, and unquoted comma rows. **Header row optional:** row 1 is skipped only if **all** its tokens are header words (emails: `email`, `emails`, `e-mail`, `allowed_emails`, `allowedemails`; domains: `domain`, `domains`, `allowed_domains`, `alloweddomains`; case-insensitive). Domains: strip a leading `@`. Everything lowercased. **Emails** are validated with the same rule as the server (Zod 4 `z.email()` semantics). **Domains** with the builder's existing domain validator, plus the wildcard rule (P3). Any invalid token → whole file rejected (I13); the error shows the sheet/row/cell and the token. A file with an extra column (e.g. a name column) therefore fails; the format guide says "single column". | CONFIRMED |
| P3 | **Wildcard semantics and domain rules** (I14). | A wildcard entry is `*.` + a base domain, e.g. `*.vit.ac.in`. It matches any email whose domain ends with `.` + base at **any depth** (`a.vit.ac.in`, `a.b.vit.ac.in`) and does **not** match the base itself (`vit.ac.in` must be listed separately). The base must have **at least 2 labels** (`*.ac.in` allowed; `*.in`, `*.com`, `*` rejected). `*` is allowed only as the whole first label. Domains are ASCII hostnames (no Unicode conversion); labels 1–63 chars of `[a-z0-9-]`, no leading/trailing hyphen, total ≤ 253. Emails: no wildcards. Manual entry accepts wildcards too (A2). | CONFIRMED |
| P4 | **Multi-choice `correct` separator** (I18 gave letters only). | Case-insensitive letters A–D; separators `,` `;` `\|` or whitespace are accepted (so `A,C`, `A;C`, `A C`); a separator-less `AC` is **rejected**; duplicates (`A,A`) or other characters → error. In CSV a comma-containing cell must be quoted (the template shows this). | CONFIRMED |
| P5 | **Imported questions vs. questions already in the builder** (I20 sub-question was unanswered). | **Append only**, in file order, after existing questions. No "replace all" (it would need a bulk-delete endpoint that does not exist). | CONFIRMED |
| P6 | **Error report** (I21 sub-question was unanswered). | The preview shows the first `IMPORT_MAX_ERRORS_SHOWN = 100` errors plus the total count. A **"Download error report (CSV)"** button exports **all** errors as `import-errors.csv` with columns `sheet,row,column,value,message`. | CONFIRMED |
| P7 | **Templates and format guide** (I25, I11). | Templates are **generated in the browser from one constant** (so they can never drift from the parser): `questions-template.csv`, `allowed-emails-template.csv`, `allowed-domains-template.csv`, and `proctora-import-template.xlsx` (sheets `Questions`, `AllowedEmails`, `AllowedDomains` + an `Instructions` sheet the parser ignores). CSV templates start with a UTF-8 BOM so Excel opens them correctly (the parser strips it). Each import dialog has **Download template** (CSV and XLSX) inside its Format guide. Example rows are real, valid rows, so the guide says "delete the example rows" and the preview shows them if left. Recommended format shown in the guide: **one value per row, single column, with a header** (I11). | CONFIRMED |
| P8 | **Libraries and file reading** (not delegated by the user). | CSV: **Papa Parse** (`delimitersToGuess: [",", ";", "\t"]`, `skipEmptyLines: "greedy"`). XLSX/XLS: **SheetJS Community Edition from the official tarball at `cdn.sheetjs.com`**, pinned to an exact version **≥ 0.19.3** that you verify on that site at install time. **Never** install the `xlsx` package from the npm registry (§4.4). | CONFIRMED |
| P9 | **UI and technical bundle** (§7: dialog states, list-manager paging, payload pre-check, copy, accessibility, parse on the main thread with a "Parsing…" state). | As written in §7. | CONFIRMED |
| P10 | **Tests** (not asked this round). | User chose to **skip installing a frontend unit-test runner for now** (matching `PROCTOR_SPEC.md` Q3), and confirmed proceeding without automated frontend unit tests while keeping typecheck, targeted lint, and verification assertions passing. **No** automated backend tests (`QUIZ_SPEC.md` O13). | CONFIRMED (amended) |

---

## 3. Concepts, architecture and caps

### 3.1 Flow

```
user picks file → [read] → [parse to rows] → [route to type] → [validate + normalize]
   → PREVIEW (counts, errors, warnings) → Confirm → builder state updated
   → (nothing sent yet) → builder's EXISTING Save → existing endpoints re-validate
```

- Nothing is sent to the server by the import itself (I8).
- Confirm updates **builder state only**. Persistence is the builder's existing save path:
  create flow → `POST /api/quizzes` (with `Idempotency-Key`); edit flow → the existing
  `PATCH /api/quizzes/:id` (lists, with `revision`) and existing question routes (new questions,
  with `revision`). Imported items are treated **exactly like manually entered ones**.
- BM0 records the real save functions and state shapes in §11.

### 3.2 Caps (chosen under delegation I9; import-time only; defined once in `lib/import/constants.ts`)

| Constant | Value | Why |
|---|---|---|
| `IMPORT_MAX_FILE_BYTES` | 5 × 1024 × 1024 | keeps in-browser parsing responsive |
| `IMPORT_MAX_LIST_ROWS` | 5000 | data rows per list file/sheet (I15 expects ≤ 1,000) |
| `IMPORT_MAX_LIST_ENTRIES` | 10000 | tokens after splitting |
| `IMPORT_MAX_QUESTION_ROWS` | 500 | keeps the save request under the JSON body limit |
| `IMPORT_MAX_ERRORS_SHOWN` | 100 | preview readability |

Exceeding a cap is a blocking error naming the cap. Additionally, at **Confirm** the importer
estimates the UTF-8 byte size of the request body the builder would then send (using the
builder's real payload builder) and **blocks** if it exceeds the server's JSON body limit
recorded by BM0 in §11 (message: "This import would make the quiz too large to save.").

---

## 4. File reading and parsing (pure library, `lib/import/`)

### 4.1 Reading

1. Extension (case-insensitive) must be `.csv`, `.xlsx` or `.xls`; else error "Unsupported file type".
2. `file.size ≤ IMPORT_MAX_FILE_BYTES`; else error.
3. Read as `ArrayBuffer`.

### 4.2 CSV

- Decode with `new TextDecoder("utf-8", { fatal: true })`; on failure error:
  "This file isn't UTF-8. In Excel choose Save As → CSV UTF-8." Strip a leading BOM.
- Papa Parse as in P8; result is `string[][]`; trim trailing empty cells per row.

### 4.3 XLSX / XLS

- `XLSX.read(buffer, { type: "array" })`. Encrypted/password-protected or unreadable → error "Couldn't read this workbook."
- Sheet → rows with `sheet_to_json(ws, { header: 1, raw: false, defval: "" })` so each cell is its **displayed text** (`w`), not the raw number. Formula cells use their cached displayed value; a formula with no cached value reads as empty.
- **Row numbers in errors are the spreadsheet's real row numbers** (add the sheet range's start row offset; header row = its real row). CSV rows are 1-based file lines of records.
- Sheet routing per P1.

### 4.4 Library safety (⟦P8⟧)

The npm `xlsx` package is no longer maintained. Versions through 0.19.2 have a prototype-pollution flaw when reading crafted files, and a fixed build is only available from `cdn.sheetjs.com` (0.19.3 or later). Rules:
- Install SheetJS CE from the **tarball URL** on `cdn.sheetjs.com` with `pnpm`, pinned exactly (≥ 0.19.3), or vendor the tarball in the repo. Record the version in §11.
- Do **not** add `xlsx` from the npm registry, and do not add any package that depends on it.
- Only import the library where it is needed (the import code path), not globally.

### 4.5 Text normalization

For every cell used: `String(v).replace(/\s+/g, " ").trim()` (I23: line breaks collapse to spaces). Fully blank rows are skipped silently.
*(Amended for coding-question imports: coding text columns preserve line breaks (`\r\n` → `\n`) instead of collapsing whitespace — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §8.8 / A6.)*

### 4.6 Error model

```ts
type ImportError = { sheet?: string; row: number; column?: string; value?: string; message: string };
type ImportWarning = { sheet?: string; row?: number; message: string };
```

An import result is either `{ ok: true, data, warnings }` or `{ ok: false, errors }`. **Any** error means `ok: false` (I13, I21): nothing is applied.

---

## 5. Allowed emails and domains

### 5.1 Pipeline (⟦P2⟧, ⟦P3⟧)

1. Rows (after header handling) → tokens (split rule in P2) → normalize (lowercase; domains: strip a leading `@`).
2. Validate every token: emails with the server-equivalent email rule; domains with the builder's existing domain validator + wildcard rule. Any failure → `ImportError` with the token as `value`.
3. Count/cap: rows ≤ `IMPORT_MAX_LIST_ROWS`, tokens ≤ `IMPORT_MAX_LIST_ENTRIES`.
4. Dedupe case-insensitively within the file (count removed). **Merge** (I12): drop tokens already in the builder's current list (count skipped), append the rest after the existing entries, preserving file order.

### 5.2 Preview numbers

`Entries in file` · `Duplicates in file (removed)` · `Already in the quiz (skipped)` · `New entries to add` · `Total after import`, plus a scrollable list of the **new** entries (wildcards tagged "pattern"). **Confirm is disabled whenever there are errors** (I13).

### 5.3 List manager (I16, ⟦P9⟧)

Shown in the Access step (create and edit), separately for emails and domains: count summary; search box (case-insensitive substring); **paginated 50 per page**; a remove (×) per entry; **Clear all** behind a confirm dialog; the **Import from file** button; and whatever manual-entry control already exists (BM0 records it). All of these change **builder state only**; the normal Save persists (edit flow sends the whole list with `revision`; a stale `revision` → the existing 409 handling).

---

## 6. Questions

*(Amended: adds an "Import coding questions" action using `CodingQuestions` and `CodingTestCases` sheets / CSVs and corresponding templates — see [`CODING_QUESTIONS_SPEC.md`](../../CODING_QUESTIONS_SPEC.md) §8.8 / A6.)*

### 6.1 Columns (chosen under delegation I17)

Row 1 is a **required header**. Header matching: lowercase, trim, spaces and hyphens → `_`. Order is free.

*(Amended: variable 2–12 options `option_a`…`option_l` and `correct` letters A–L; A–D-only files remain valid — see [`AI_QUIZ_AGENT_SPEC.md`](AI_QUIZ_AGENT_SPEC.md) §4.5 / A2.)*

| Column | Required | Rule |
|---|---|---|
| `prompt` | yes | non-empty |
| `option_a`, `option_b` | yes | non-empty |
| `option_c` … `option_l` | no | optional trailing options up to 12; blanks allowed only **after** the last used option (no gaps); all used options must be unique (case-insensitive, after normalization) |
| `correct` | yes | letters A–L within the question's option count per ⟦P4⟧ |
| `type` | no | blank → inferred (I19); else `single_choice` or `multi_choice` (case-insensitive) |
| `points` | no | blank → `1`; else a positive integer (`^\d+$`, > 0) |

- Missing required column or duplicated column name → one error on row 1.
- Unknown columns are **ignored** with a warning "Ignored column(s): …".
- In workbook mode the sheet is `Questions`; in single-sheet mode the first sheet (P1).

### 6.2 Row rules

1. Empty rows skipped; otherwise parse every field per §6.1 and §4.5.
2. `correct` → set of letters (A–L within used option count). **Inference** (type blank): `1` correct → `single_choice`; `>= 2` correct (requires `options >= 3` and `correct <= options - 1`) → `multi_choice`; `0` or `correct == options.length` → error.
3. If `type` is given it must agree with the count: `single_choice` ⇒ exactly `1`; `multi_choice` ⇒ `options >= 3` and `1 ≤ correct ≤ options − 1`. Disagreement → error.
4. Build the candidate `{ type, prompt, options: [{text, isCorrect} × 2..12 in A→L order], points }` and run the builder's **existing question validator** on it; any message it returns becomes an `ImportError` for that row.
5. Rows ≤ `IMPORT_MAX_QUESTION_ROWS`.
6. **Duplicate prompts (I22):** compare lowercase, whitespace-collapsed prompts, within the file **and** against the builder's current questions. Duplicates produce an `ImportWarning` listing the rows; they do **not** block.
7. Any error → whole file rejected (I21).

### 6.3 Applying (⟦P5⟧)

On Confirm, the parsed questions are **appended** to the builder's question list in file order, as ordinary unsaved questions the creator can edit/reorder/delete. Positions, ids and option ids are assigned by the builder/server exactly as for manually added questions.

### 6.4 Preview

Totals (questions, single vs multi, total points), warnings, and a scrollable table of **every** parsed row (up to the cap): `#`, type, prompt, options A–L (all present options) with the correct ones marked, points. **Confirm is disabled whenever there are errors.** *(Templates regenerated for `option_a`…`option_l`; A–D-only files unchanged — A2.)*

---

## 7. UI (⟦P9⟧ unless stated)

### 7.1 Dialog (shared shell)

States: `idle` → `parsing` → `preview` (errors **or** success). Accessible modal (focus trap, `Esc` closes, `aria-live` announcement of the result). `<input type="file" accept=".csv,.xlsx,.xls">`. Choosing another file restarts from `parsing`. **Cancel** closes without changing anything. Parsing runs on the main thread after yielding one frame so the "Parsing…" state paints. Drag-and-drop is **not** built.

### 7.2 Format guide (inside every dialog; I11, I25)

Collapsible "Format guide" with: accepted types; the **recommended layout** with a small example table; the rules for that type (CSV must be UTF-8; delimiter is auto-detected; workbook sheet names); and **Download template (CSV)** / **Download template (XLSX)**.

| Dialog | Recommended-format text (proposed copy) |
|---|---|
| Emails | "One email per row in a single column, with a header named `email`. A comma-separated list in one cell also works." |
| Domains | "One domain per row in a single column, with a header named `domain`. Use `*.example.edu` to allow all subdomains." |
| Questions | "One question per row. Columns: `type` (optional), `prompt`, `option_a`–`option_d`, `correct` (e.g. `B`, or `A,C` for multiple), `points` (optional, default 1). Delete the example rows." |

### 7.3 Preview and errors

Success: the numbers/tables from §5.2 or §6.4, warnings in a distinct block, **Confirm** and **Cancel**. Errors: "N problems found. Nothing was imported." + the first 100 errors (`sheet · row · column · value · message`) + **Download error report (CSV)** (⟦P6⟧) + **Choose another file**; **Confirm is disabled.**

### 7.4 Four states

Every dialog and list manager covers loading, empty, error and success states (the same pattern as the existing "Notify me" button).

---

## 8. Backend: wildcard domain support (BM1, ⟦P3⟧)

- **One matcher** in the existing pure eligibility module (`access.ts`):
  ```ts
  matchesDomainEntry(entry: string, emailDomain: string): boolean {
    if (entry.startsWith("*.")) return emailDomain.endsWith("." + entry.slice(2));
    return emailDomain === entry;
  }
  ```
  Eligibility (O7) becomes: both lists empty, **or** any `allowedEmailDomains` entry matches via this function, **or** the lowercased email is in `allowedEmails`.
- **Every** place that decides eligibility (slug resolve, public listing filter, start attempt, `canStart`/`blockedReason`) must use this one function. BM0 lists those call sites in §11; BM1 verifies none re-implements the check.
- **Schema:** `allowedEmailDomains` entries normalize (trim, lowercase, strip leading `@`) and then accept **either** an exact domain (existing rule, unchanged) **or** a wildcard per P3; otherwise 422 `VALIDATION_ERROR`.
- No Prisma change (I15); no new endpoint; no new error code.
- Postman updated: create/patch with wildcard entries, invalid wildcards, eligibility cases.

---

## 9. Modules

Each: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one.

### BM0 — Discovery, baseline & amendments
**Status:** DONE — 2026-12-04 · **Depends on:** — · **Blocked by:** —
**Deliverables:**
- Verify the trackers of `QUIZ_SPEC.md` and `PROCTOR_SPEC.md` are all `DONE`; else STOP and ask.
- Read the builder (create and edit): state shape for questions and access lists, the existing manual-entry controls, the existing client validators (question, email, domain) and their constants, the save functions and payload builders for each flow, and how edit-mode `PATCH` treats arrays (replace vs merge).
- Record in §11: frontend validation library and whether Zod 4 is available, test runner + commands, the server's JSON body limit on quiz routes, the exact current domain-validation rule, and every eligibility call site.
- Record the baseline backend and frontend typecheck/lint results.
- Apply A1–A5; show the user the status of P1–P10 and ask for any still `OPEN`.
**Acceptance:**
- [x] Base modules verified DONE (or user consulted)
- [x] §11 fully filled
- [x] A1–A5 applied
- [x] User shown the open-decision list

### BM1 — Backend: wildcard domain support
**Status:** DONE — 2026-12-04 · **Depends on:** BM0 · **Blocked by:** P3
**Deliverables:** §8 in full.
**Acceptance:**
- [x] `matchesDomainEntry` implemented once and used by **all** eligibility call sites
- [x] Wildcard matches subdomains at any depth and **not** the base itself
- [x] `*.in`, `*.com`, `*`, `a*.x.com`, `x.*.com` rejected; `*.ac.in` accepted
- [x] Exact-domain behaviour unchanged
- [x] `pnpm typecheck` shows no new errors; Postman updated

### BM2 — Import core library (pure) + unit tests
**Status:** DONE — 2026-12-04 · **Depends on:** BM0 · **Blocked by:** P1, P2, P3, P4, P8, P10
**Deliverables:** `lib/import/{constants,readFile,parseCsv,parseWorkbook,route,normalize,listImport,questionImport,templates,payloadSize}.ts` (BM0 may adjust the folder to repo convention, recorded in §11); pinned library installs per §4.4; typed results per §4.6. **No React in this folder.**
**Acceptance:**
- [x] Extension/size/UTF-8/BOM handling per §4.1–4.2 (invalid UTF-8 → the exact message)
- [x] Delimiters comma, semicolon, tab detected; quoted commas and newlines handled
- [x] `.xlsx` and `.xls` both read; displayed text used; real row numbers reported (including a sheet whose data starts at row 3)
- [x] Routing: workbook mode, single-sheet mode, and the "sheet missing" error exactly as P1
- [x] List pipeline: tokenization, header detection, `@` strip, lowercase, dedupe, merge counts, all invalid-token errors, wildcard validation per P3
- [x] Question pipeline: header rules, ignored-column warning, inference, `type` consistency, points default/validation, option-uniqueness, reuse of the builder validator, duplicate-prompt warnings (file + existing), every error carries sheet/row/column
- [x] Every cap in §3.2 enforced with a clear message
- [x] Payload-size check implemented against the recorded JSON limit
- [x] **Template round-trip test:** every generated template parses with **zero errors**
- [x] Verification checks for all of the above pass (automated Jest/Vitest skipped per amended P10); SheetJS pinned `0.20.3` from official `cdn.sheetjs.com` tarball; no `xlsx` from the npm registry

### BM3 — Shared import UI shell, format guide & templates
**Status:** DONE — 2026-12-04 · **Depends on:** BM2 · **Blocked by:** P6, P7, P9
**Deliverables:** reusable dialog (states in §7.1), Format guide (§7.2), template download buttons, preview/error components (§7.3), error-report CSV export, accessibility.
**Acceptance:**
- [x] Dialog states `idle/parsing/preview` work; Cancel never changes builder state
- [x] Confirm disabled with any error; enabled otherwise
- [x] First 100 errors shown with total; the CSV report contains **all** errors
- [x] Template buttons download the generated CSV/XLSX files; CSV templates carry the BOM
- [x] Focus trap, `Esc`, `aria-live` verified
- [x] `tsc --noEmit` and ESLint pass cleanly (`0` issues; automated React Testing Library suite skipped per amended P10)

### BM4 — Allowed emails/domains import + list manager
**Status:** DONE — 2026-12-04 · **Depends on:** BM1, BM3 · **Blocked by:** P1, P2, P3, P9
**Deliverables:** "Import emails" and "Import domains" actions in the Access step (create and edit); preview per §5.2; list manager per §5.3; wiring to builder state only.
**Acceptance:**
- [x] Append + dedupe against the existing list; counts correct
- [x] An invalid token rejects the whole file; nothing applied
- [x] List manager: count, search, paging at 50, remove one, clear all (with confirm)
- [x] Create flow saves the lists via the existing `POST` with the normal Save
- [x] Edit flow saves via the existing `PATCH` with `revision`; stale revision handled by the existing 409 UI
- [x] Wildcard entries are shown tagged "pattern" and are accepted by the server
- [x] Import never calls the API by itself

### BM5 — Questions import
**Status:** NOT STARTED · **Depends on:** BM3 · **Blocked by:** P4, P5, P9
**Deliverables:** "Import questions" action in the Questions step (create and edit); preview per §6.4; append per §6.3.
**Acceptance:**
- [ ] Imported questions appear in the builder list, editable, after existing ones, in file order
- [ ] A bad row rejects the whole file; the row/column/message is shown
- [ ] Duplicate prompts warn but do not block
- [ ] Create flow: saved by the normal Save draft; edit flow: saved by the existing add-questions route with `revision`
- [ ] Confirm blocked when the resulting request would exceed the JSON body limit
- [ ] Imported questions pass the server's validation on save (manually verified with a mixed single/multi file)

### BM6 — Docs sync & final audit
**Status:** NOT STARTED · **Depends on:** BM4, BM5 · **Blocked by:** —
**Deliverables:** sync `CLAUDE.md` (map, directory, API notes for wildcard domains, dependencies, journal); complete §12.
**Acceptance:**
- [ ] `CLAUDE.md` reflects the shipped feature, the pinned SheetJS source, and the wildcard rule
- [ ] §1 shows 7 / 7 DONE
- [ ] §12 all ticked

---

## 10. Out of scope and known limitations

**Out of scope (do not build, do not stub):** any server upload endpoint or file storage; Google Sheets / URL import; `.tsv`, `.txt`, `.ods` files; drag-and-drop; importing quiz settings (title, timing, etc.); rich text, images, equations; export of existing lists or questions; "replace" mode; bulk-delete endpoint; wildcard **emails**; Unicode/IDN domain conversion; non-UTF-8 CSV encodings; parsing in a Web Worker.

**Known limitations (do not "solve" these silently):**
1. Client-side validation mirrors, but does not replace, server validation; the server may still reject on save.
2. Password-protected or corrupt workbooks are unsupported.
3. Merged cells only keep the top-left value, so the others are read as empty and may produce errors.
4. A formula without a cached value is read as empty.
5. Large files (up to the caps) may briefly freeze the UI while parsing on the main thread.
6. Template example rows are real rows; if the user leaves them in, they are imported (the preview shows them).
7. There is no undo after Confirm other than the list manager and the question editor, before saving.

## 11. Facts recorded by BM0 (AI fills)

| Item | Value |
|---|---|
| Base trackers verified DONE | `PROCTOR_SPEC.md`: `PM0–PM10` DONE (`11/12`), `PM11` NOT STARTED (test runner skipped under `P12`). `quiz_service.md`: `M0–M3` DONE (`4/14`), `M4–M12` code-complete / marked `IN PROGRESS (pending typecheck/lint)`, `M13` NOT STARTED — user consulted |
| Builder state shape (questions, access lists) | `frontend/components/quiz/QuizBuilder.tsx`: `questions: BuilderQuestionInput[]` (`localId`, `serverId?`, `type`, `prompt`, `points: string`, 4× `options: { text, isCorrect }`); `settings: BuilderSettingsInput` (`allowedEmailDomainsText: string`, `allowedEmailsText: string`) |
| Existing manual-entry controls (emails/domains) | `QuizBuilder.tsx` Step 1 Access panel (`lines 794–823`): `<input type="text" id="quiz-domains">` (`allowedEmailDomainsText`) and `<input type="text" id="quiz-emails">` (`allowedEmailsText`), comma-separated |
| Existing client validators + constants (question, email, domain) | `frontend/lib/quizValidation.ts`: `OPTIONS_PER_QUESTION = 4`, `SINGLE_CORRECT_COUNT = 1`, `MULTI_MIN_CORRECT = 1`, `MULTI_MAX_CORRECT = 3`, `HOSTNAME_RE`, `EMAIL_RE`, `parseCsvList`, `validateSettings`, `validateQuestions`, `validateQuizBuilder` |
| Frontend validation library (Zod 4 available?) | None installed in `frontend/package.json` — plain TypeScript validators (`zod@^4.6.2` is backend-only) |
| Save functions / payload builders (create flow, edit flow) | `QuizBuilder.tsx`: `buildSettingsPayload()` parses lists via `parseCsvList`; create calls `handleSaveNewDraft()` → `quizCreatorApi.create` (`POST /api/quizzes` + `Idempotency-Key`); edit settings calls `handleSaveEditedSettings()` → `quizCreatorApi.update` (`PATCH /api/quizzes/:id` with `revision`); edit questions calls `handleSaveQuestionInEdit()` → `quizCreatorApi.updateQuestion` or `quizCreatorApi.addQuestions(id, revision, [q])` |
| Edit-mode `PATCH` array semantics (replace vs merge) | Whole-array replacement (`backend/src/modules/quiz/quiz.service.ts` lines 217–222 overwrites `allowedEmailDomains` / `allowedEmails` when present) |
| Server JSON body limit on quiz routes | `2mb` (`express.json({ limit: "2mb" })` on `/api/quizzes` and `/api/attempts` in `backend/src/app.ts` lines 40–41; `100kb` default elsewhere) |
| Exact current domain-validation rule (server) | `backend/src/modules/quiz/quiz.schema.ts` line 76 uses `allowedEmailDomains: z.array(z.string()).optional()`, normalized via `normalizeDomains` (`trim().toLowerCase().replace(/^@/, "")` in `access.ts`), with no hostname validation yet (`allowedEmails` uses `z.array(z.email()).optional()`) |
| Eligibility call sites (files/functions) | `access.ts` (`isEligible`), `quiz.discovery.service.ts` (`getQuizBySlug` calls `isEligible`), `attempt.repository.ts` (`startOrResumeAttempt` calls `isEligible`), and `quiz.discovery.repository.ts` (`listPublicQuizzes` lines 56–66 filters inline via `{ allowedEmailDomains: { has: domain } }`) |
| Test runner and commands | Frontend: **none installed** (`frontend/package.json` scripts: `dev`, `build`, `start`, `lint`); Backend: `jest@30.5.1` + `@swc/jest` (`pnpm test`) |
| Frontend component/lib folder convention | `frontend/lib/` (e.g. `lib/proctor/`, `lib/quizValidation.ts`, `lib/quizApi.ts`) and `frontend/components/` (e.g. `components/quiz/`, `components/proctor/`, `components/ui/`) |
| Baseline backend typecheck / frontend typecheck + lint | Backend `pnpm typecheck`: pass (0 errors); Frontend `tsc --noEmit`: pass (0 errors); Frontend `pnpm run lint`: fail (`exit 1`, 21 pre-existing problems — 15 errors, 6 warnings; 0 problems on `QuizBuilder.tsx` & `quizValidation.ts`) |
| Pinned SheetJS version and source (BM2) | `xlsx@0.20.3` from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (plus `papaparse@^5.7.1`) |

## 12. Final audit checklist (BM6)

- [ ] The file never leaves the browser; no upload endpoint exists; no cell contents are logged
- [ ] Any error rejects the whole file; Confirm is disabled while errors exist
- [ ] Import only changes builder state; persistence uses the existing save paths
- [ ] Emails/domains: append + dedupe; lowercase; leading `@` stripped; wildcard rules per P3
- [ ] One eligibility matcher, used everywhere
- [ ] Questions: letters A–D, type inferred when blank, duplicates warn only, appended after existing
- [ ] Generated templates parse with zero errors
- [ ] SheetJS installed only from the official tarball at ≥ 0.19.3; no npm-registry `xlsx`
- [ ] All open decisions P1–P10 show `CONFIRMED`
- [ ] Manual checks done: Excel-saved CSV (comma and semicolon locale), CSV UTF-8 with BOM, `.xlsx`, `.xls`, three-sheet workbook, single-sheet workbook
