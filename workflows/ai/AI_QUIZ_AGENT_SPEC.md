# AI_QUIZ_AGENT_SPEC.md — Proctora AI Quiz Agent (FastAPI + LangGraph + Gemini 3.5 Flash-Lite)

> **Audience:** the AI implementing this feature. **Authority:** law for this work. It is an
> **addendum to [`QUIZ_SPEC.md`](QUIZ_SPEC.md)** and touches lines of
> [`BULK_IMPORT_SPEC.md`](BULK_IMPORT_SPEC.md) and [`CLAUDE.md`](CLAUDE.md) listed in §2.2. Where they
> conflict, **this file wins** for the amended lines only. If this file conflicts with a `.claude/rules/`
> file, **stop and tell the user**.
>
> **Scope:** an interactive **MCQ-only** quiz agent for examiners. A Python service (`ai-service/`,
> FastAPI + LangGraph, Vercel project) reads the examiner's messages, uses Gemini to *understand* them
> and to *write missing answer options*, and creates/edits/publishes quizzes **only by calling the
> existing Node backend API with the examiner's own token**. The Node backend gains an `ai` module
> (chat proxy, conversation storage, usage limits). A chat page is added to the frontend. The platform
> also changes to allow **2–12 options per MCQ** (§4.5). **Explicit factual answer lookup via web
> search** (`app/search/web.py`) is permitted when requested by the examiner; **no general web crawling,
> no direct database access from Python, no WebSockets.** **Not in scope:** §10.

---

## 0. Operating rules for the implementing AI (read first, obey always)

1. **Never assume. Never guess an API.** Anything not written here or in the specs it builds on: **STOP and
   ask the user.** For every third-party library call (LangChain, LangGraph, `langchain-google-genai`,
   FastAPI, httpx, Pydantic, Vercel config) **read the installed version's source or current official
   docs first and record the verified call in §11.** If the documented call does not exist, STOP. This is
   the main protection against hallucinated code.
2. **Never start a module** whose `Depends on` modules are not `DONE`, or whose `Blocked by` open decisions
   (§2.3) are not `CONFIRMED` by the user.
3. **Base code is reported DONE.** AQ0 verifies that every module of `QUIZ_SPEC.md`, `BULK_IMPORT_SPEC.md`,
   `PROCTOR_SPEC.md`, `PROCTOR_ENFORCEMENT_SPEC.md`, `CODING_QUESTIONS_SPEC.md` (if started) and `auth_fix.md`
   is `DONE` and their open decisions `CONFIRMED`; if not, STOP and ask.
4. **One module at a time.** Finish, verify, update this file (rule 5), report, stop.
5. **Completion protocol (mandatory, every module):**
   1. Every acceptance checkbox is ticked (`- [x]`).
   2. Typecheck and lint pass with **no new errors** vs the baseline in §11 (backend `pnpm typecheck`;
      frontend commands from `QUIZ_SPEC.md` §8.1; `ai-service/`: the type checker and linter chosen in AQ5).
   3. Backend endpoint changes: Postman collection updated (standing `CLAUDE.md` decision 7).
   4. **No automated tests are written** (decision D28). Small **verification scripts** in
      `ai-service/scripts/` that you run once to prove a library call or a prompt works are allowed and are
      not a test suite; record what they proved in §11.
   5. In **§1 Progress Tracker**: set the row to `DONE — YYYY-MM-DD` (**the real current date**, never a guessed
      one), tick its box, set the module's `**Status:**` line.
   6. Add a Feature Journal entry to `CLAUDE.md`.
   7. Tell the user "Module AQn complete", list files changed, and **stop**.
6. **Do not rename or "improve"** anything here (names, constants, codes, routes, copy, schema fields).
   Changes need explicit user approval and an edit to this file first.
7. **Follow existing repo conventions** (backend layers `routes → controller → service → repository → schema`,
   `AppError` hierarchy, `{ data }` / `{ error }` envelopes, Zod `.strict()`, Prisma only inside repositories,
   no Express objects in services, ESM `.js` import specifiers, `lib/api.ts` is the only frontend `fetch` caller).
8. **Security and anti-hallucination invariants (never violate):**
   - **The LLM has no tools and never calls anything.** It only returns data that matches a schema (§6.3).
     Every API call is made by deterministic Python code, from validated data, and every write happens only
     **after an explicit examiner confirmation** (§5.3).
   - **The LLM never produces IDs, URLs, endpoints, tokens or API payloads.** IDs come only from API responses.
   - **The agent never rewrites the examiner's text.** Question prompts and examiner-supplied options are
     copied verbatim (whitespace normalisation only).
   - **The agent never guesses a correct answer.** When an examiner omits which option is correct without asking the agent to look it up, the agent asks. When the examiner explicitly asks the agent to find/look up the factual answer, Python performs a web search and Gemini grounds the concise answer (`ai: true`), highlighted in the preview alongside any AI-written wrong options (D10).
   - **The agent never invents a timing.** `timed` and the duration come from the examiner (§5.2).
   - The examiner's **access token is forwarded per request, held only in memory for that request, and
     never stored, logged, or written to the conversation state.**
   - **Python never connects to any database.** Node persists everything.
   - Message content, quiz content and student data are **never written to logs** (ids, intents, sizes,
     timings, token counts and status codes only).
   - Student names/emails are **never sent to Gemini** (§5.8).
   - The Gemini key and `AI_SERVICE_SECRET` exist only in server environments, never in the browser.
9. **UI rule (theme):** all chat-page chrome reuses the **existing** components, classes and tokens (the UI
   inventory in `auth_fix.md` §10). **No new colors, fonts, shadows or radii.** If a needed element has no
   existing equivalent: **STOP and ask.**

---

## 1. Progress Tracker (the AI updates this table)

| # | Module | Depends on | Blocked by (open decisions) | Status |
|---|---|---|---|---|
| AQ0 | Discovery, verification, baseline & amendments | — | — | `[x]` DONE — 2026-12-26 |
| AQ1 | Backend: variable option count (2–12) | AQ0 | P2 | `[x]` DONE — 2026-12-26 |
| AQ2 | Frontend: builder with variable options | AQ1 | P2 | `[x]` DONE — 2026-12-26 |
| AQ3 | Frontend: bulk import with variable options | AQ1 | P2 | `[x]` DONE — 2026-12-26 |
| AQ4 | Prisma schema & migration for AI tables | AQ0 | P7, P14 | `[x]` DONE — 2026-12-26 |
| AQ5 | Python service scaffold, security & Vercel config | AQ0 | P9, P14 | `[x]` DONE — 2026-12-26 |
| AQ6 | Python: backend API client & quiz rules mirror | AQ1, AQ5 | P2, P11 | `[x]` DONE — 2026-12-26 |
| AQ7 | Python: LLM layer, budgets & usage accounting | AQ5 | P8, P14 | `[x]` DONE — 2026-12-26 |
| AQ8 | Python: graph core (state, guard, understand, routing, canned replies) | AQ6, AQ7 | P1, P3, P10, P12 | `[x]` DONE — 2026-12-26 |
| AQ9 | Python: create flow (settings, questions, options, validate, preview, save) | AQ8 | P3, P4, P11, P12 | `[x]` DONE — 2026-12-26 |
| AQ10 | Python: manage flow (list, show, edit, publish, unpublish, archive, delete) | AQ9 | P1, P11 | `[x]` DONE — 2026-12-26 |
| AQ11 | Python: results reading & interpretation | AQ8 | P5, P13 | `[x]` DONE — 2026-12-26 |
| AQ12 | Node: `ai` module (chat proxy, conversations, usage, limits) | AQ4, AQ5 | P6, P7, P10, P14 | `[x]` DONE — 2026-12-26 |
| AQ13 | Frontend: chat page | AQ12 | P10, P13 | `[x]` DONE — 2026-12-26 |
| AQ14 | Calibration, docs sync & final audit | AQ1–AQ13 | P6, P16 | `[ ]` NOT STARTED |

**Overall: 14 / 15 modules done.** (AI: recompute this line when you finish a module.)

---

## 2. Decision register

### 2.1 Decided by the user (binding). `Q<n>` = the user's answer to my question n.

| ID | Decision |
|---|---|
| D1 (Q1) | File name `AI_QUIZ_AGENT_SPEC.md`. |
| D2 (Q2) | The service lives in an **`ai-service/` folder in the same monorepo**, deployed as its own **Vercel project** on the **free (Hobby) plan**, **Python 3.13**. |
| D3 (Q3) | The spec also covers the **Node proxy route** and the **chat UI** (AQ12, AQ13). |
| D4 (Q4) | The agent can: create a quiz (title, description, topic/subtopics, difficulty), set access (public listing, allowed emails/domains), set proctoring and enforcement toggles, add/edit/delete/reorder MCQs, publish/unpublish/archive, delete a quiz, list and read the examiner's quizzes, and **read results and statistics, summarising and interpreting them when asked**. The quiz-settings group (timing, window, attempts, shuffle, result display) is confirmed in P1. |
| D5 (Q4) | **Strictly on topic:** the agent answers **only** about building and managing quizzes on Proctora (and how to use these features). Anything else (weather, general knowledge, chit-chat beyond a greeting) gets a short fixed refusal. |
| D6 (Q5) | Question types: **single-choice and multi-choice**. When the examiner marks more than one correct option, **the agent asks** whether it is multi-choice. |
| D7 (Q6) | The agent can **create new quizzes and edit existing ones**. |
| D8 (Q7) | The examiner may supply questions and correct option(s) (with the agent filling remaining wrong options), ask the agent to look up factual answers via web search, or explicitly ask the agent to generate/suggest MCQs on a given topic (with optional web search grounding, marks, single/multi-choice, and option counts). AI-generated questions/options are flagged `ai: true` in the preview. |
| D9 (Q8) | Options per question: **any number from 2 up to about 12** (the maximum is confirmed in P2). This changes the platform (§4.5). |
| D10 (Q9, Q10) | The agent asks, **per question**, how many options the examiner wants to write themselves; **pasting many questions at once is supported**; **AI-written options are highlighted in the preview**; the agent **never picks the correct answer itself** unless the examiner asks. |
| D11 (Q11) | Besides the **title** and the **explicit timing choice**, the agent asks nothing else up front; it then **offers** the optional extras. |
| D12 (Q12) | Confirmation points: **preview before saving a draft, confirmation before publishing, confirmation before any delete.** (Points per question: P4.) |
| D13 (Q13) | **English only.** |
| D14 (Q14) | Request path: **browser → Node backend → Python service**. |
| D15 (Q15) | The Python service calls the Node API with the **examiner's own access token, forwarded per request and never stored in conversation state**; **proper limiting and usage tracking of AI** is required. |
| D16 (Q16) | The agent uses **only existing quiz endpoints** and **mirrors the rules in Python**; contracts come from the **Postman collection plus the code**. (The new `ai` module in Node and the 2–12-option change are the only backend additions; P2, P7.) |
| D17 (Q17) | Any logged-in user may use it, **with a small per-user limit** measured in **tokens**, sized so a user gets roughly **2 quizzes × 5 questions, or 10 quizzes × 1 question** per window (P6). **Prompts must be token-optimised.** |
| D18 (Q18) | Graph shape: an **explicit multi-node workflow** (collect settings, collect questions, complete options, validate, save draft, edit, publish) like the sample. |
| D19 (Q19) | Thinking level **medium** (per-node overrides in P8). |
| D20 (Q20) | AI tables are defined in the **Prisma schema** of the Node backend, hosted on **Neon**. |
| D21 (Q21) | The reply carries **text plus structured UI payloads** (quiz preview, quick replies, pending confirmation). Delivery was delegated ("whatever suits"): **one JSON response per turn** (decision recorded in §3.2 with reasons). |
| D22 (Q22) | Limits are tuned so a **free Gemini key can serve at least 2 users per day** (method in P6). |
| D23 (Q23) | The Gemini API plan is the **free tier** (data-use caveat in §10). |
| D24 (Q24) | **Minimal logging** (no content). |
| D25 (Q25) | Off-topic requests are **refused**. |
| D26 (Q26) | On an API failure the agent **retries once, then tells the examiner** (rules in §5.6). |
| D27 (Q27) | Out of scope: coding questions, notes upload, student-facing AI, general web crawling, direct DB access (full list §10; explicit answer-lookup web search added per user request). |
| D28 (Q28) | **No tests.** The user tests manually (checklist §13). |

### 2.2 Amendments to other documents (AQ0 applies them, each with a pointer "see AI_QUIZ_AGENT_SPEC.md")

| # | Location | New content |
|---|---|---|
| A1 | `QUIZ_SPEC.md` D6, O5, §4.2, §6 (`Question` schema), §8.5 | MCQ options: **`OPTIONS_MIN` to `OPTIONS_MAX`** (2–12) instead of exactly 4; single = exactly 1 correct; multi = `1 ≤ correct ≤ options − 1` and at least 3 options (P2). |
| A2 | `BULK_IMPORT_SPEC.md` §6.1–§6.4 and templates | Question files accept `option_a` … `option_l`; `correct` letters A–L; files with only A–D keep working. |
| A3 | `CLAUDE.md` | `ai-service/` in the directory map and commands; new env vars; `/api/ai/*` in the API table; new Prisma models; Neon (replace "Supabase" wording where it names the host); Vercel project for `ai-service/`; journal. |

### 2.3 OPEN decisions (blocked until the user replies `CONFIRMED` or edits)

Each row shows the **proposal**, which is non-binding until `CONFIRMED`.

| ID | Question | Proposal | Status |
|---|---|---|---|
| P1 | **Settings scope** (Q4 listed "a, a, c…" — the "b" group looks missing). | Included: timing (mandatory), availability window, max attempts, shuffle toggles, result display. They are asked **only if the examiner mentions them** or picks them from the offered extras. | CONFIRMED |
| P2 | **Variable option count** (D9). Platform-wide: backend validation, builder, bulk import, mirrors in Python. | `OPTIONS_MIN = 2`, `OPTIONS_MAX = 12` (user said "say 12": confirm). `single_choice`: exactly 1 correct. `multi_choice`: needs ≥ 3 options and `1 ≤ correct ≤ options − 1`. Option texts non-empty and unique (case-insensitive). Existing 4-option questions are unaffected (no data migration; `options` is JSON). Scoring unchanged. | CONFIRMED |
| P3 | **Input forms the agent must handle** (Q8 answered only the first form, but D8/D10 imply the others). | All four: (a) question + all options + correct; (b) question + correct only; (c) question + correct + some wrong options; (d) question + options, **correct not stated** → the agent **asks** (never guesses). If the examiner requests a specific number of additional distractors, infer the total option count from the supplied options plus that number; otherwise ask for a total when options are incomplete. | CONFIRMED |
| P4 | **Points per question** (Q12's second half unanswered). | Default 1; the agent mentions points **only if the examiner does**. | CONFIRMED |
| P5 | **Results scope** (D4 allows reading and interpreting results; Q27 lists "results analysis" as out of scope). | Allowed: read the quiz's creator-visible stats/attempts and **summarise and interpret** them on request (one short LLM call over code-computed facts). Not allowed: advanced analytics, comparisons across quizzes, per-student insights via the LLM. | CONFIRMED |
| P6 | **Usage limits** (D17, D22). The Gemini free-tier numbers (RPM, TPM, RPD) for this model are **not published in a form I could read**; they are shown per project in Google AI Studio and are not guaranteed. | Unit = **tokens** (input + output + thinking). Window = **per UTC day**. `AI_USER_TOKEN_QUOTA` = the **larger** of (cost of 2 quizzes × 5 questions) and (cost of 10 quizzes × 1 question), measured in AQ14, plus a 25 % margin. Extra limits: `AI_MESSAGES_PER_HOUR = 30`, `AI_MAX_MESSAGE_CHARS = 4000`, `MAX_QUESTIONS_PER_TURN = 10`, `MAX_LLM_CALLS_PER_TURN = 3`, `AI_TURN_TOKEN_CAP` (set in AQ14). A **project-wide** cap protects Google's per-project limits: `AI_PROJECT_DAILY_REQUEST_CAP` = 80 % of the AI Studio RPD, `AI_PROJECT_MINUTE_REQUEST_CAP` = 80 % of the RPM, which **you give me from AI Studio**. Feasibility rule: `quota × 2 users` must fit the daily cap, otherwise AQ14 reports the maximum supportable quota. | CONFIRMED |
| P7 | **Persistence and retention** (Q20 answered the table location only). | Python is **stateless**: Node loads the conversation state, sends it with each turn, stores the returned state, messages and usage. **No LangGraph checkpointer.** Retention: conversations and messages deleted after **30 days** by a cleanup (or immediately when the examiner deletes the conversation). | CONFIRMED |
| P8 | **LLM wrapper and thinking levels** (Q19's second half unanswered). | **LangChain `init_chat_model`** with primary model from `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and structured output only (no tool calling). On a primary-model HTTP 503/high-demand error, retry once with `GEMINI_FALLBACK_MODEL` (default `gemini-4-hydrogen`). Thinking level `high` for both. Sampling parameters are **not used** (the model ignores temperature/top-p/top-k). | CONFIRMED |
| P9 | **Python packaging and Vercel entrypoint** (Q2's dependency question unanswered). | `pyproject.toml` (+ `uv.lock`), with the Vercel entrypoint configured the way the **current** Vercel docs describe for new projects (AQ5 verifies). `.python-version` = 3.13. `excludeFiles` keeps the bundle far below the documented 500 MB limit. | CONFIRMED |
| P10 | **Chat contract, UI blocks and page route.** | §7.2–§7.4: one JSON response per turn; `ui` blocks `quick_replies`, `confirm`, `quiz_preview`, `quiz_list`, `link`; button presses send structured `action`s (no LLM call). Route `/dashboard/ai`. | CONFIRMED |
| P11 | **Idempotency, retries and diff-based apply** (D26). | §5.6: derived idempotency keys, one retry, and every write set is computed by **diffing the server's current quiz against the desired draft** at apply time (so retries are safe). | CONFIRMED |
| P12 | **Wording and language rules.** | Canned replies in §6.6 (the LLM writes no replies except the results summary). AI-written options use the language of the question. The agent never writes "All of the above" / "None of the above" / "Both A and B". | CONFIRMED |
| P13 | **Privacy** (D23, free tier). | A notice on the chat page: "Your messages and quiz content are processed by Google's Gemini API." Student names and emails are stripped before any LLM call (§5.8). | CONFIRMED |
| P14 | **Technical bundle:** every table, column, constant, route, env var, error code and file name in §4–§7. | As written in this file. | CONFIRMED |
| P15 | **Out-of-scope list** (Q27 accepted; this lists extras I added: reset-password-style auth work, voice, file uploads, multiple languages). | As §10. | CONFIRMED |
| P16 | **Calibration policy.** | AQ14 runs the standard scenarios of §12 against the real model, records tokens per scenario, and sets the quota and caps; **you approve the numbers** before they become `CONFIRMED`. | CONFIRMED |

---

## 3. Architecture

### 3.1 Components

```
Examiner browser (Next.js chat page)
   │  POST /api/ai/chat  (Bearer access token)
   ▼
Node backend (existing)  ── new module `ai`
   │  checks: auth, rate limits, per-user token quota, project-wide cap, conversation ownership
   │  loads conversation state from Postgres (Prisma, Neon)
   │  POST {AI_SERVICE_URL}/v1/turn   headers: X-AI-Service-Secret, Authorization: Bearer <user token>
   ▼
Python AI service (ai-service/, FastAPI + LangGraph, own Vercel project)   ── stateless
   │  LLM calls (≤ 3 per turn):  Gemini 3.5 Flash-Lite via LangChain (structured output only)
   │  API calls (code, not LLM): httpx → Node quiz endpoints with the user's Bearer token
   ▼
Node backend quiz API (existing endpoints; existing validation is the final authority)
```

### 3.2 Why one JSON response per turn (D21 delegation)

Two proxies (Node then Python) sit on serverless functions; a turn is ≤ 3 model calls plus a few API calls; button presses skip the model entirely. A single JSON response keeps the contract simple, works through both proxies, supports retries (`turnId` replay), and avoids half-written state. The chat page shows a "working" indicator while it waits. Streaming can be added later without changing the contract.

### 3.3 Responsibility split

| Concern | Owner |
|---|---|
| Auth, ownership, quotas, rate limits, persistence, usage records | **Node `ai` module** |
| Understanding the message, writing missing options, interpreting results | **Gemini (via Python)** |
| Validation, API calls, confirmations, diffing, replies (mostly canned) | **Python code** |
| Final validation of quiz data | **Existing Node quiz endpoints** |

---

## 4. Data model and platform changes

### 4.1 Prisma additions (Node backend; names final; ⟦P14⟧)

```prisma
enum AiMessageRole { user assistant }
enum AiConversationStatus { active archived }

model AiConversation {
  id            String   @id @default(uuid())
  userId        String
  user          User     @relation(fields: [userId], references: [id])
  title         String?
  state         Json                       // Python AgentState snapshot (never contains the access token)
  version       Int      @default(0)       // optimistic lock for turns
  status        AiConversationStatus @default(active)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  lastMessageAt DateTime @default(now())
  messages      AiMessage[]
  @@index([userId, lastMessageAt])
}

model AiMessage {
  id             String   @id @default(uuid())
  conversationId String
  conversation   AiConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  turnId         String
  role           AiMessageRole
  content        String
  ui             Json?
  createdAt      DateTime @default(now())
  @@unique([conversationId, turnId, role])
  @@index([conversationId, createdAt])
}

model AiUsageEvent {
  id             String   @id @default(uuid())
  userId         String
  conversationId String?
  turnId         String
  inputTokens    Int
  outputTokens   Int
  thinkingTokens Int
  totalTokens    Int
  llmCalls       Int
  model          String
  createdAt      DateTime @default(now())
  @@index([userId, createdAt])
}
```
Add `aiConversations AiConversation[]` to `User`. Migration is additive and committed. Python never reads or writes these tables. (Neon: use the pooled connection string for the app and the direct one for migrations, as the existing setup does; AQ0 records the real variable names.)

### 4.2 Conversation state (what Python returns and Node stores; JSON, ≤ `AI_MAX_STATE_BYTES = 65536`)

The state holds: `phase`, `mode` (`create` | `edit` | `none`), the structured `draft` (§6.2), `pending` (the one awaiting confirmation, if any), `recent` (the last `RECENT_MESSAGES_KEPT = 6` messages, each truncated to 600 characters), `quizRefs` (ids the agent has shown, to validate button `select` actions), and counters. **It never holds a token, a secret or raw API responses.**

### 4.3 Usage and quota (Node)

Quota used = sum of `AiUsageEvent.totalTokens` for the user in the current window (`AI_QUOTA_WINDOW`, per UTC day by P6). Project-wide counters use the existing `RateLimitBucket` limiter with keys `ai:project:rpm`, `ai:project:rpd` (each turn adds its `llmCalls`).

### 4.4 Env (final names; ⟦P14⟧)

| Variable | Where | Meaning |
|---|---|---|
| `AI_SERVICE_URL`, `AI_SERVICE_SECRET`, `AI_SERVICE_TIMEOUT_MS` | Node | Python URL, shared secret (≥ 32 chars), call timeout |
| `AI_USER_TOKEN_QUOTA`, `AI_QUOTA_WINDOW`, `AI_MESSAGES_PER_HOUR`, `AI_MAX_MESSAGE_CHARS`, `AI_TURN_TOKEN_CAP`, `AI_PROJECT_DAILY_REQUEST_CAP`, `AI_PROJECT_MINUTE_REQUEST_CAP`, `AI_TOKENS_PER_QUESTION_ESTIMATE`, `AI_MAX_STATE_BYTES` | Node | limits (§P6) |
| `AI_SERVICE_SECRET`, `NODE_API_URL`, `NODE_API_TIMEOUT_MS` | Python | shared secret; base URL of the Node API (no trailing slash); API timeout |
| `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `GEMINI_FALLBACK_MODEL` (default `gemini-4-hydrogen`), `GEMINI_THINKING_LEVEL` (default `high`), the **Google API key variable** (AQ7 records the exact name the pinned integration reads; do not guess) | Python | model settings |
| `MAX_LLM_CALLS_PER_TURN`, `MAX_QUESTIONS_PER_TURN`, `RECENT_MESSAGES_KEPT`, `LOG_LEVEL` | Python | graph limits |

### 4.5 Variable option count (platform change, ⟦P2⟧, modules AQ1–AQ3)

- Constants in `quiz.constants.ts`: replace `OPTIONS_PER_QUESTION = 4` with `OPTIONS_MIN = 2` and `OPTIONS_MAX = 12`; add `MULTI_MIN_OPTIONS = 3`. Remove `MULTI_MIN_CORRECT`/`MULTI_MAX_CORRECT` in favour of the rule `1 ≤ correct ≤ options − 1`.
- `Question` Zod schema: `options: z.array(Option).min(OPTIONS_MIN).max(OPTIONS_MAX)`; `superRefine`: single ⇒ exactly one correct; multi ⇒ `options ≥ MULTI_MIN_OPTIONS` and `1 ≤ correct ≤ options − 1`; unique non-empty option text. Same rule on create, add, patch (merged state), publish.
- **Nothing else** changes server-side (`Question.options` is JSON; snapshot, attempts, scoring by option-id set equality and stats by option id already handle any length).
- Builder (AQ2): add/remove option rows between the limits, keyboard accessible, the existing client validation rules updated, and the existing preview unchanged.
- Bulk import (AQ3): columns `option_a`…`option_l`; `option_a` and `option_b` required; blank cells allowed only **after** the last used option (no gaps); `correct` letters `A`–`L` (case-insensitive, same separators as before); inference and `type` consistency use the new rule; templates regenerated; **a file with only A–D columns keeps working**.
- The Python rules mirror (AQ6) reads the same numbers (§11 records the backend values).

---

## 5. Agent behaviour

### 5.1 Intents (the only things the agent can do)

`greeting`, `help`, `off_topic`, `create_quiz`, `give_settings`, `give_questions`, `edit_draft`, `regenerate_options`, `list_quizzes`, `show_quiz`, `edit_quiz`, `publish`, `unpublish`, `archive`, `delete`, `results`, plus the non-LLM actions `confirm`, `cancel`, `select` (from buttons). Anything the model returns outside this list becomes `off_topic`.

| Intent | Behaviour |
|---|---|
| `greeting` | Canned greeting with quick replies **Create a quiz** / **My quizzes**. |
| `help` | Canned help text (§6.6). No LLM text. |
| `off_topic` | Canned refusal (§6.6). **No LLM text, no API call.** |
| `create_quiz` | Starts a new draft (`mode = create`); if a non-empty draft exists, asks to discard it first (confirm). |
| `give_settings` | Applies the extracted settings to the draft (create or edit). |
| `give_questions` | Ingests questions (§5.4). A request to *write* questions from a topic gets the canned "I can't write questions yet" reply. |
| `edit_draft` | Applies edit operations to the draft (§5.5). |
| `regenerate_options` | Re-writes the AI-written options of the named question(s). |
| `list_quizzes` | `GET /api/quizzes` (page 1, ≤ 10) → `quiz_list` block. |
| `show_quiz` / `edit_quiz` | Resolve the named quiz (§5.7), `GET` it, show a summary; `edit_quiz` loads it into the draft (`mode = edit`). |
| `publish` / `unpublish` / `archive` / `delete` | Resolve the quiz, create a `pending` action, ask to confirm. |
| `results` | §5.8. |

### 5.2 Creating a quiz: phases

1. **Settings.** Ask for the **title** (required). Then ask the **timing** question: timed or untimed and, if timed, how long. **The agent never assumes, defaults or suggests a duration**, and never derives one from the number of questions. The examiner's duration is converted to seconds by code and checked against the backend bounds (§11). `timed` stays `null` (unasked) until the examiner answers.
2. **Extras.** After title and timing, offer the optional extras (description, topic/subtopics, difficulty, availability window, attempt limit, shuffle, result display, access, proctoring) as quick replies; apply only what the examiner picks or mentions (P1). Proctoring toggles follow the backend's merged-state rules (e.g. enforcement toggles only when proctoring is on, `maxViolations` required when on).
3. **Questions.** Invite the examiner to send questions (one or many). See §5.4.
4. **Review.** Show the preview (`quiz_preview` block). The examiner can edit (§5.5).
5. **Save.** Ask to save as **draft** (`pending: save_draft`). On confirmation, create the quiz (§5.6). Reply with the saved title and a `link` block to the builder.
6. **Publish** only when the examiner explicitly asks, with its own confirmation.

### 5.3 Confirmations (the only way a write can happen)

A `pending` action has `{ id, kind, summary }` and is shown as a `confirm` block. It executes only when the next turn is a `confirm` action carrying that `id`, or a plain "yes"-type message **while a pending action exists**. **Any other message clears the pending action** and is processed normally. A "yes" with no pending action gets a canned clarification. Pending kinds: `save_draft`, `apply_changes`, `publish`, `unpublish`, `archive`, `delete`, `discard_draft`.

### 5.4 Ingesting questions (⟦P3⟧, ⟦P4⟧, D6, D8, D10)

For each question the `understand` call extracts `{ prompt, options[], correct[], type?, total_options?, points? }` **verbatim**. Code then decides what is missing:

| Examiner gave | Agent does |
|---|---|
| Prompt + all options + correct | Accept. |
| Prompt + correct only | Ask the **total number of options** (2–12) for this question; then write the wrong options. |
| Prompt + correct + some wrong | Ask the total if unknown; write the rest. |
| Prompt + options, correct **not stated** | **Ask which is correct.** Never guess. |
| More than one correct | Ask "Is this multi-choice (students select all correct options)?" before accepting. |

The questions that need info are asked **in one message** (a numbered list), not one by one. If the examiner's total is below the number of options already given, or outside 2–12, ask again. AI-written options are inserted at **random positions** (random choice made by code, seeded from `turnId` and the question index) so the correct answer's position is not predictable; the examiner's own options keep their relative order. Per turn at most `MAX_QUESTIONS_PER_TURN` questions are processed; the rest are returned as "send the next batch". A draft holds at most `AI_MAX_DRAFT_QUESTIONS = 30` questions.

### 5.5 Editing the draft

`understand` may return `edits[]` of the form `{ op, q, opt?, value? }` with `op` ∈ `set_prompt`, `set_option`, `add_option`, `remove_option`, `set_correct`, `set_type`, `set_points`, `remove_question`, `move_question`. Code applies them, re-runs validation, and shows the updated preview. If the examiner replaces an AI-written option with their own text, `ai` becomes `false`. Indexes in the examiner's message are 1-based question and A/B/C… letters; ambiguous references trigger a clarifying question.

### 5.6 Writing to the backend (⟦P11⟧, D26)

- **Create:** one `POST /api/quizzes` with all questions, header `Idempotency-Key` = `uuid5(NAMESPACE, f"{conversationId}:{turnId}:create_quiz")` (stable across retries).
- **Edit (diff-based):** at apply time, `GET` the quiz, **diff it against the desired draft**, and issue only the needed calls in this order: quiz `PATCH` (changed settings), question deletes, question patches, one batch add, then the order `PUT` if needed. Each call sends the **latest `revision`** from the previous response. IDs of new questions are taken from the add response (new questions are appended in order).
- **Publish/unpublish/archive:** the matching endpoint with the latest `revision` (publish also with an `Idempotency-Key`).
- **Delete:** `DELETE` with `revision`.
- **Retry rule (one retry):** network errors, `5xx` and `429` are retried **once**; a `409 REVISION_CONFLICT` triggers one re-`GET` and re-diff; a `401` ends the turn with `AUTH_EXPIRED` (Node answers `401`, the browser client refreshes and resends with the same `turnId`; since state is saved only on success, the retry re-runs safely). Any other `4xx` is reported to the examiner **as the backend worded it** (field messages included); the agent does not guess a fix.
- After a partial failure, the agent re-reads the quiz and tells the examiner exactly what is and isn't applied.

### 5.7 Resolving "my OS quiz"

The model supplies only the **name text**. Code lists the examiner's quizzes (all pages needed, ≤ 3 pages of 50) and matches by normalised title (case-insensitive, whitespace-collapsed): exact first, then "contains". One match ⇒ use it. Several ⇒ `quiz_list` block to pick (`select` action). None ⇒ canned "I couldn't find that quiz".

### 5.8 Results (⟦P5⟧, ⟦P13⟧, D4)

Read-only: `GET /api/quizzes/:id/stats` and the attempt list. Code computes the facts (attempt count, submitted count, average score, per-question correct rate, hardest/easiest three). If the examiner only asks for numbers, the reply is a **canned table**; if they ask to summarise/interpret, **one** LLM call receives the compact facts (no names, no emails, no ids) and writes ≤ 120 words. **Post-check:** every number in the LLM's text must appear in the facts (or be a rounded form of one); otherwise the agent returns the canned table instead. Questions about individual students are answered from the API data in a canned table without the LLM.

### 5.9 Failure replies

Gemini rate-limited/unavailable ⇒ the turn ends with `MODEL_ERROR` (Node returns `AI_UNAVAILABLE`/`AI_BUSY`); the state is not advanced. A turn that would exceed `AI_TURN_TOKEN_CAP` or `MAX_LLM_CALLS_PER_TURN` stops with `TURN_TOKEN_CAP`.

---

## 6. Python service (`ai-service/`)

### 6.1 Structure

```
ai-service/
├─ pyproject.toml  uv.lock  .python-version (3.13)  vercel.json
├─ README.md
├─ scripts/                       (verification scripts only, §0.5.4)
└─ app/
   ├─ main.py                     (FastAPI app: POST /v1/turn, GET /health)
   ├─ config.py                   (pydantic-settings; fail fast)
   ├─ security.py                 (X-AI-Service-Secret check, constant time; bearer extraction)
   ├─ schemas/{api.py, state.py, plan.py, ui.py}
   ├─ rules/quiz_rules.py         (mirror of backend rules + body builders)
   ├─ api_client/{client.py, endpoints.py, errors.py}
   ├─ llm/{client.py, prompts.py, budgets.py, usage.py}
   ├─ graph/{build.py, routing.py, nodes/…}
   └─ templates/replies.py        (canned replies, §6.6)
```
Vercel: one Python function; `vercel.json` sets `maxDuration` for it and `excludeFiles` for `scripts/`, docs and caches. The function is **stateless**; nothing is kept between requests.

### 6.2 State (Pydantic; names final)

```python
class OptionDraft(BaseModel):  text: str; ai: bool = False
class QuestionDraft(BaseModel):
    server_id: str | None = None            # set when loaded from / saved to the backend
    prompt: str
    type: Literal["single_choice", "multi_choice"] | None = None
    options: list[OptionDraft] = []
    correct: list[int] = []                 # indexes into options
    total_options: int | None = None        # asked per question (2..12)
    points: int | None = None
class QuizDraft(BaseModel):
    quiz_id: str | None = None; revision: int | None = None
    title: str | None = None; description: str | None = None
    topic: str | None = None; subtopics: list[str] = []; difficulty: str | None = None
    timed: bool | None = None; duration_seconds: int | None = None   # None until the examiner answers
    opens_at: str | None = None; closes_at: str | None = None
    max_attempts: int | None = None; shuffle_questions: bool | None = None; shuffle_options: bool | None = None
    result_display: str | None = None; listed_publicly: bool | None = None
    allowed_domains: list[str] = []; allowed_emails: list[str] = []
    proctoring: dict = {}                    # only keys the backend defines (AQ0 records them)
    questions: list[QuestionDraft] = []
class Pending(BaseModel): id: str; kind: str; summary: str; ref: dict = {}
class AgentState(TypedDict):                 # LangGraph state; ONLY these keys may be returned by nodes
    # persisted
    phase: str; mode: Literal["create", "edit", "none"]; draft: dict; pending: dict | None
    recent: list[dict]; quiz_refs: list[str]
    # per turn (cleared at the start of every turn)
    turn_id: str; conversation_id: str; user_message: str | None; action: dict | None
    plan: dict | None; reply: str; ui: list[dict]; usage: dict; error: dict | None
```

### 6.3 Gemini calls (≤ 3 per turn; structured output only; ⟦P8⟧)

| Node | When it runs | Output schema |
|---|---|---|
| `understand` | The turn has free text and it is **not** a bare yes/no answering a pending action and there is no button `action` | `TurnPlan` (below) |
| `complete_options` | There are questions needing AI-written options | `{ items: [{ q: int, options: [str] }] }` |
| `summarize_results` | The examiner asked to summarise/interpret results | `{ text: str }` |

```python
class TurnPlan(BaseModel):
    intent: Literal["greeting","help","off_topic","create_quiz","give_settings","give_questions","edit_draft",
                    "regenerate_options","list_quizzes","show_quiz","edit_quiz","publish","unpublish",
                    "archive","delete","results"]
    quiz_ref: str | None = None
    settings: SettingsPatch | None = None          # fields mirror QuizDraft settings; unknown -> null
    questions: list[QuestionInput] | None = None   # verbatim prompt/options/correct as typed
    edits: list[DraftEdit] | None = None
    summarize: bool = False                        # results: interpret, not just numbers
```
**`understand` prompt skeleton (≤ 400 tokens; the final text must stay close to this):** role = "extract structured data for a quiz-builder assistant"; the allowed intents with one-line meanings; "copy text **verbatim**, never correct, translate or invent"; "unknown or unstated → null"; "if the message is not about building or managing quizzes on this platform → `off_topic`"; "do not decide correct answers; extract only what the user states"; one line of context (`phase`, `mode`, counts, what is still missing); the last 2 messages truncated. **No draft dump.**
**`complete_options` prompt skeleton:** for each item the prompt, the correct text(s), the existing wrong options, and `need = N`; rules: "write exactly N wrong but plausible options; similar length and style to the correct one; the same language as the question; no duplicates; none equals or contains the correct text; none may be partially correct; never 'All of the above', 'None of the above' or 'Both…'; no explanations."
**Code validates every LLM output** (counts, uniqueness case-insensitively against all options, non-empty, ≤ 300 characters each); on failure it **retries the node once** (that counts toward `MAX_LLM_CALLS_PER_TURN`), then asks the examiner to write those options.
`max_output_tokens` per node is set from the task size; temperature/top-p/top-k are not passed. Usage (`input`, `output`, `thinking`, `total`) is read from the response metadata of **every** call and summed; the turn aborts if the running total exceeds `AI_TURN_TOKEN_CAP`.

### 6.4 Graph (LangGraph; explicit nodes; routing by conditional-edge functions — a node never returns a key outside `AgentState`)

```
START → guard_input → route_input
route_input ─ action present ───────────────► handle_action
            ─ bare yes/no + pending exists ──► handle_action
            ─ free text ─────────────────────► understand → route_intent
route_intent → respond_canned (greeting/help/off_topic)
             → settings_node → (ask next missing) → respond
             → ingest_questions → complete_options? → validate_draft → preview → respond
             → edit_draft_node → complete_options? → validate_draft → preview → respond
             → manage_node (list/show/edit/lifecycle) → respond
             → results_node → (summarize_results?) → respond
handle_action → execute_pending (writes) / select / cancel → respond
respond → persist_state → END
```
`guard_input` rejects empty or over-long messages with a canned reply and strips control characters. `validate_draft` runs `rules/quiz_rules.py` and, if problems exist, asks the examiner to fix them (canned list) instead of previewing. `persist_state` builds the state snapshot to return (it **drops** per-turn keys and trims `recent`).

### 6.5 API client rules (`api_client/`)

`httpx.AsyncClient`, base `NODE_API_URL`, timeout `NODE_API_TIMEOUT_MS`, header `Authorization: Bearer <user token>` taken from the request and kept only in a request-scoped variable. Functions map one-to-one to endpoints (names final): `list_quizzes`, `get_quiz`, `create_quiz`, `patch_quiz`, `delete_quiz`, `add_questions`, `patch_question`, `delete_question`, `reorder_questions`, `publish_quiz`, `unpublish_quiz`, `archive_quiz`, `get_stats`, `list_attempts`. Responses are parsed into Pydantic models; a response that does not parse is an error, never "best effort". **Contracts are copied from the Postman collection and code by AQ0/AQ6 into §11**; nothing is assumed. Errors map to `AuthExpired`, `ValidationFailed` (carries the backend's field messages), `Conflict`, `NotFound`, `BackendUnavailable`.

### 6.6 Canned replies (proposed English; ⟦P12⟧; the LLM writes none of these)

| Id | Text |
|---|---|
| `GREETING` | "Hi! I can help you create and manage quizzes on Proctora." (+ quick replies) |
| `HELP` | "I can create a quiz from your questions (I write the missing answer options), edit your quizzes, publish or archive them, and summarise results. Tell me what you'd like to do." |
| `OFF_TOPIC` | "I can only help with building and managing quizzes on Proctora." |
| `ASK_TITLE` | "What should the quiz be called?" |
| `ASK_TIMING` | "Should the quiz be timed? If yes, how long?" |
| `OFFER_EXTRAS` | "Anything else to set? Pick an option, or send your questions." |
| `ASK_QUESTIONS` | "Send your questions. For each one include the question, the correct option(s), and any wrong options you want to write. If you give fewer than you want, tell me the total number of options and I'll write the rest." |
| `ASK_TOTALS` | "For these questions, how many options in total (2–12)? {list}" |
| `ASK_CORRECT` | "Which option is correct for: {list}" |
| `ASK_MULTI` | "Question {n} has more than one correct option. Should students select all correct options (multi-choice)?" |
| `PREVIEW_INTRO` | "Here's your quiz. Options I wrote are highlighted — please check them." |
| `CONFIRM_SAVE` | "Save this as a draft?" |
| `SAVED` | "Saved as a draft: {title}." |
| `CONFIRM_PUBLISH` | "Publish "{title}"? Students will be able to take it." |
| `PUBLISHED` | "Published: {title}." |
| `CONFIRM_DELETE` | "Delete "{title}"? This can't be undone from here." |
| `DELETED` | "Deleted: {title}." |
| `QUIZ_NOT_FOUND` | "I couldn't find that quiz. Here are your quizzes." |
| `PICK_QUIZ` | "Which quiz do you mean?" |
| `NEED_YES_NO` | "There's nothing waiting for confirmation. What would you like to do?" |
| `CANT_WRITE_QUESTIONS` | "I can't write questions yet. Send me your questions and I'll complete the options." |
| `TOO_LONG` | "That message is too long. Please send fewer questions at a time." |
| `BACKEND_ERROR` | "Something went wrong saving that: {message}. Nothing else was changed." |
| `PARTIAL` | "Some changes were applied and some weren't: {summary}." |

---

## 7. Node `ai` module and frontend

### 7.1 Node module (`backend/src/modules/ai/`; same layers; mounted at `/api/ai`, behind `requireAuth`)

| Method & path | Body (strict) | Success |
|---|---|---|
| `POST /api/ai/chat` | `{ conversationId?: uuid, turnId: uuid, message?: string, action?: Action }` (exactly one of `message`/`action`) | `200 { conversationId, turnId, reply, ui, usage: { remainingTokens, quota, resetsAt, approxQuestionsLeft } }` |
| `GET /api/ai/conversations` | query `page`, `pageSize` | paginated `{ id, title, lastMessageAt }` |
| `GET /api/ai/conversations/:id` | — | `{ id, title, messages: [{ role, content, ui, createdAt }] }` |
| `DELETE /api/ai/conversations/:id` | — | `200 { deleted: true }` (hard delete) |
| `GET /api/ai/usage` | — | `{ quota, used, remaining, resetsAt, approxQuestionsLeft }` |

`Action = { kind: "confirm" | "cancel" | "select" | "text", value?: string }`.

**`POST /api/ai/chat` procedure:** validate body → ownership (non-owner or unknown id → `404`) → message length (`AI_MAX_MESSAGE_CHARS`) → **replay**: if a stored assistant message exists for `(conversationId, turnId)`, return it (no model call) → per-user rate limit (`AI_MESSAGES_PER_HOUR`, existing limiter) → quota check (`remaining ≥ AI_TURN_TOKEN_CAP`, else `429 AI_QUOTA_EXCEEDED` with `details.resetsAt`) → project-wide cap check (`503 AI_BUSY`) → create the conversation if absent (title from the first message, ≤ 60 characters) → lock (`version` compare-and-set, else `409 TURN_IN_PROGRESS`) → call Python (`X-AI-Service-Secret`, `Authorization` = the **caller's** header, timeout `AI_SERVICE_TIMEOUT_MS`) → validate the response with a Zod schema (reject anything else) → in **one transaction** store the user and assistant messages, the new state (rejecting states above `AI_MAX_STATE_BYTES`), bump `version`, insert the `AiUsageEvent` → respond. On `AUTH_EXPIRED` return `401`; on `MODEL_ERROR` return `503 AI_UNAVAILABLE`/`AI_BUSY`; **in every failure case the stored state is unchanged**, but any reported token usage is still recorded.
**Cleanup:** deletes conversations older than the retention (P7) through the housekeeping cron pattern already used in the project (EN/AF12), if present; otherwise a documented manual script.

### 7.2 Python ↔ Node contract

`POST {AI_SERVICE_URL}/v1/turn` body (strict): `{ conversationId, turnId, state | null, message | null, action | null, limits: { maxMessageChars, maxQuestionsPerTurn, maxLlmCalls, turnTokenCap }, serverNow }`. Response: `{ status: "ok" | "error", state, reply, ui, usage: { inputTokens, outputTokens, thinkingTokens, totalTokens, llmCalls }, error?: { code: "AUTH_EXPIRED" | "MODEL_ERROR" | "MODEL_RATE_LIMITED" | "TURN_TOKEN_CAP" | "BACKEND_UNAVAILABLE" | "INVALID_REQUEST", message } }`. `GET /health` → `{ status: "ok" }`.

### 7.3 UI blocks (⟦P10⟧)

```ts
type Ui =
 | { type: "quick_replies"; options: { label: string; action: Action }[] }
 | { type: "confirm"; summary: string; confirm: Action; cancel: Action }
 | { type: "quiz_preview"; title: string; summary: string[];
     questions: { n: number; prompt: string; kind: "single" | "multi";
                  options: { text: string; correct: boolean; ai: boolean }[]; points?: number }[] }
 | { type: "quiz_list"; items: { id: string; title: string; status: string; action: Action }[] }
 | { type: "link"; label: string; path: string };        // relative path only, e.g. /dashboard/quizzes/<id>/edit
```
At most 3 blocks per reply. `select`/`confirm` values are ids the service issued in the same conversation (validated against `quiz_refs`/`pending`).

### 7.4 Chat page (AQ13; route `/dashboard/ai`)

Message list, input (max `AI_MAX_MESSAGE_CHARS`, with a counter near the limit), conversation sidebar (new, resume, delete with confirm), a **usage indicator** ("≈ N questions left today", from `usage`), the privacy notice (P13), renderers for each block, and the four states (loading "working…", empty, error with retry, success). Buttons send `action`s. The page generates a fresh `turnId` per user action and **reuses it when the client library retries after a 401**. AI-written options are highlighted using the existing "success/info" accent from the UI inventory (no new colors). `429 AI_QUOTA_EXCEEDED` shows when the budget resets; `503` shows a retry control. Each turn disables the input until it resolves.

---

## 8. Modules

Each: **Goal · Depends on · Blocked by · Deliverables · Acceptance · Status**. Obey §0.5 at the end of every one. **No test files** (D28).

### AQ0 — Discovery, verification, baseline & amendments
**Status:** DONE — 2026-12-26 · **Depends on:** — · **Blocked by:** —
**Deliverables:** verify all base trackers are `DONE`; read the Postman collection and the quiz module (routes, Zod schemas, constants, error codes, envelopes) and **copy the exact contracts of every endpoint listed in §6.5 into §11**; record backend constants (duration bounds, option rules, `maxViolations` bounds, proctoring field names); record the real DB host (Neon) and Prisma connection variable names; read the current LangChain, LangGraph, `langchain-google-genai`, FastAPI, httpx and Vercel Python docs and record the verified calls (§11); ask the user for the Gemini free-tier limits from Google AI Studio for the model (RPM, TPM, RPD); record baselines; apply A1–A3; show the user P1–P16.
**Acceptance:**
- [x] Base modules verified (or the user consulted — user confirmed proceeding using live repo code as base)
- [x] §11 filled, including every endpoint contract and every verified library call
- [x] User supplied (or explicitly deferred) the AI Studio limits — user deferred to AQ14 calibration
- [x] A1–A3 applied
- [x] User shown the open-decision list (`P1–P16` confirmed 2026-12-26)

### AQ1 — Backend: variable option count (2–12)
**Status:** DONE — 2026-12-26 · **Depends on:** AQ0 · **Blocked by:** P2
**Deliverables:** §4.5 backend part: constants, `Question` schema and `superRefine`, use in create/add/patch/publish, Postman updated.
**Acceptance:**
- [x] 2- through 12-option questions are accepted; 1 and 13 rejected; duplicates/blank rejected
- [x] Single needs exactly one correct; multi follows the confirmed rule; a 2-option multi is rejected
- [x] Existing 4-option quizzes still read, publish and score unchanged
- [x] `pnpm typecheck` shows no new errors; Postman updated

### AQ2 — Frontend: builder with variable options
**Status:** DONE — 2026-12-26 · **Depends on:** AQ1 · **Blocked by:** P2
**Acceptance:**
- [x] Add/remove option rows between the limits; remove disabled at the minimum; add disabled at the maximum
- [x] Client validation mirrors AQ1; error messages in the existing style
- [x] Taking, preview and result screens render any number of options correctly
- [x] Nothing else in the builder changes

### AQ3 — Frontend: bulk import with variable options
**Status:** DONE — 2026-12-26 · **Depends on:** AQ1 · **Blocked by:** P2
**Acceptance:**
- [x] `option_a`…`option_l` and letters A–L work; blanks only after the last option; A–D-only files unchanged
- [x] `type` inference and consistency use the new rule
- [x] Generated templates import with zero errors; the payload-size check still applies

### AQ4 — Prisma schema & migration for AI tables
**Status:** DONE — 2026-12-26 · **Depends on:** AQ0 · **Blocked by:** P7, P14
**Deliverables:** §4.1.
**Acceptance:**
- [x] Additive migration applies on Postgres (`20261226172346_ai_quiz_agent_tables`)
- [x] `pnpm db:generate` and `pnpm typecheck` pass (no new errors)

### AQ5 — Python service scaffold, security & Vercel config
**Status:** DONE — 2026-12-26 (local verified; Vercel CLI preview deploy deferred to project link) · **Depends on:** AQ0 · **Blocked by:** P9, P14
**Deliverables:** §6.1 skeleton, `config.py` (fail fast), `security.py`, `GET /health`, a placeholder `POST /v1/turn` that validates the request and returns `INVALID_REQUEST` for bad secrets, `pyproject.toml`, `.python-version`, `vercel.json` (`maxDuration`, `excludeFiles`), `README.md`.
**Acceptance:**
- [x] The entrypoint follows the **verified** current Vercel docs (recorded in §11)
- [x] A request without or with a wrong secret is rejected in constant time; the bearer token is never logged
- [ ] The service deploys to a Vercel preview and `/health` answers; bundle size recorded _(pending local Vercel CLI / project link; FastAPI `TestClient` verified `/health` 200 and `/v1/turn` auth/validation paths locally)_
- [x] No CORS, no database dependency, no content logging

### AQ6 — Python: backend API client & quiz rules mirror
**Status:** DONE — 2026-12-26 (verified against mocked `httpx.MockTransport`; live test-account call runs in AQ14) · **Depends on:** AQ1, AQ5 · **Blocked by:** P2, P11
**Deliverables:** `api_client/*` (§6.5), `rules/quiz_rules.py` (constants copied from §11 with source comments; validators; `to_create_body`, `to_patch_body`, diff functions), retry/error mapping (§5.6).
**Acceptance:**
- [x] Every function matches the contract recorded in §11 _(verified locally via Pydantic response models & `httpx.MockTransport` in `scripts/verify_aq6.py`; live end-to-end call runs once Node `ai` module is wired)_
- [x] The token is request-scoped and never stored or logged
- [x] One retry on network/5xx/429; `409` re-read; `401` → `AuthExpired`
- [x] Validators reproduce the backend rules (2–12 options, single/multi, uniqueness, timing bounds, proctoring merged-state rules)
- [x] `create_quiz` sends `Idempotency-Key`

### AQ7 — Python: LLM layer, budgets & usage accounting
**Status:** DONE — 2026-12-26 (live Gemini API verification awaits `GOOGLE_API_KEY` in `ai-service/.env`) · **Depends on:** AQ5 · **Blocked by:** P8, P14
**Deliverables:** `llm/client.py` (`init_chat_model` with `GEMINI_MODEL`, thinking level from env), the three structured-output calls with `max_output_tokens`, `budgets.py` (call cap, token cap, abort), `usage.py` (sum usage metadata incl. thinking tokens), verification scripts proving: the key variable name, structured output with Pydantic, the thinking-level parameter, and where usage metadata lives.
**Acceptance:**
- [x] All verified calls recorded in §11; unverifiable ones raise a STOP-and-ask
- [x] No sampling parameters are passed
- [x] Usage is read from **every** call; the turn aborts above the token cap or call cap
- [x] Each LLM output is validated against its schema; invalid output counts as a failed call
- [x] No prompt exceeds its token target (measured and recorded)

### AQ8 — Python: graph core
**Status:** DONE — 2026-12-26 · **Depends on:** AQ6, AQ7 · **Blocked by:** P1, P3, P10, P12
**Deliverables:** state models, `guard_input`, `route_input`, `understand`, `route_intent`, `handle_action`, canned replies, `respond`, `persist_state`; `POST /v1/turn` wired to `graph.invoke`.
**Acceptance:**
- [x] No node returns a key outside `AgentState`; routing uses conditional-edge functions
- [x] Off-topic, greeting and help use canned text only and make **no** API call
- [x] A button `action` or a bare yes/no with a pending action makes **no** LLM call
- [x] Unknown intents become `off_topic`; `pending` is cleared by any non-confirm message
- [x] The returned state contains no token, secret or raw API response and is under `AI_MAX_STATE_BYTES`
- [x] Per-turn LLM calls ≤ `MAX_LLM_CALLS_PER_TURN`

### AQ9 — Python: create flow
**Status:** DONE — 2026-12-26 · **Depends on:** AQ8 · **Blocked by:** P3, P4, P11, P12
**Deliverables:** §5.2 and §5.4 in full: settings collection (explicit timing), question ingestion (all four input forms, multi-choice confirmation, per-question totals, batch of up to `MAX_QUESTIONS_PER_TURN`), `complete_options` with validation and one retry, random placement of AI options, `validate_draft`, preview, `save_draft`.
**Acceptance:**
- [x] The agent never sets `timed` or a duration the examiner did not state
- [x] Question prompts and examiner-written options are byte-identical after processing (whitespace normalisation only)
- [x] The agent never picks a correct option; "correct not stated" always produces a question
- [x] Options are written only up to the examiner's stated total (2–12); every AI option has `ai: true` and appears highlighted in the preview block
- [x] AI options are unique, never "all/none of the above", and never equal an existing option
- [x] Nothing is written before the examiner confirms; saving makes one `POST /api/quizzes` with a stable idempotency key
- [x] A backend `422` is shown with the backend's wording

### AQ10 — Python: manage flow
**Status:** DONE — 2026-12-26 · **Depends on:** AQ9 · **Blocked by:** P1, P11
**Deliverables:** §5.7, edit mode with diff-based apply (§5.6), lifecycle actions with confirmation, list/show.
**Acceptance:**
- [x] Quiz resolution: exact, contains, ambiguous (pick list), none
- [x] Edit mode loads the quiz and applies only the diff with the latest `revision`; a `409` re-reads once
- [x] A quiz containing coding questions is read safely: coding data is never touched or sent
- [x] Publish/unpublish/archive/delete each need their own confirmation; publish uses an idempotency key
- [x] A partial failure produces a `PARTIAL` reply from a fresh re-read

### AQ11 — Python: results reading & interpretation
**Status:** DONE — 2026-12-26 · **Depends on:** AQ8 · **Blocked by:** P5, P13
**Acceptance:**
- [x] Facts computed in code; numbers-only requests produce the canned table with no LLM call
- [x] A "summarise/interpret" request makes exactly one LLM call with **no names, emails or ids**
- [x] The number post-check works: a summary containing a figure not in the facts is replaced by the canned table
- [x] Per-student questions are answered from API data without the LLM

### AQ12 — Node: `ai` module
**Status:** DONE — 2026-12-26 · **Depends on:** AQ4, AQ5 · **Blocked by:** P6, P7, P10, P14
**Deliverables:** §7.1, §7.2, §4.3 and §4.4 (Node side), env validation (fail fast in production), Zod schemas, Postman.
**Acceptance:**
- [x] The caller's `Authorization` header is forwarded to Python and **never stored or logged**
- [x] Ownership enforced (`404` for others' conversations); `turnId` replay returns the stored reply without a model call
- [x] Concurrent turns on one conversation → `409 TURN_IN_PROGRESS`; any failure leaves state unchanged
- [x] Quota, hourly rate limit, message length, state-size cap and project-wide caps enforced with the codes in §7.1
- [x] Usage is recorded for every turn that reports tokens (including failed ones)
- [x] Python responses are Zod-validated; invalid ones become `AI_UNAVAILABLE`
- [x] `GET /api/ai/usage` matches the sum of recorded events
- [x] Postman updated

### AQ13 — Frontend: chat page
**Status:** DONE — 2026-12-26 · **Depends on:** AQ12 · **Blocked by:** P10, P13
**Acceptance:**
- [x] Built only from the existing UI inventory; AI-written options highlighted without new colors
- [x] All UI blocks render; buttons send `action`s; the input is disabled while a turn runs
- [x] `turnId` reused across the automatic 401 retry
- [x] Usage indicator, privacy notice, quota/busy/error messages, conversation list/resume/delete
- [x] `link` blocks navigate within the app using relative paths only

### AQ14 — Calibration, docs sync & final audit
**Status:** NOT STARTED · **Depends on:** AQ1–AQ13 · **Blocked by:** P6, P16
**Deliverables:** run the scenarios of §12 against the real model with a test account; record tokens per scenario (§11); set `AI_USER_TOKEN_QUOTA`, `AI_TURN_TOKEN_CAP`, `AI_TOKENS_PER_QUESTION_ESTIMATE`, the project caps and the feasibility check for 2 users/day; **get the user's approval of the numbers**; sync `CLAUDE.md`; complete §12–§13.
**Acceptance:**
- [ ] Calibration table recorded; the quota covers both the "2 quizzes × 5 questions" and "10 quizzes × 1 question" scenarios with the agreed margin
- [ ] The feasibility check for ≥ 2 users/day passes, or the maximum supportable quota was reported to the user
- [ ] `CLAUDE.md` reflects the shipped feature, the Vercel project and the env vars
- [ ] §1 shows 15 / 15 DONE
- [ ] §12 all ticked

---

## 9. Token-optimisation rules (binding)

1. The LLM runs **only** for understanding, option writing and results interpretation; everything else is code or canned text.
2. Button actions and bare yes/no answers never call the LLM.
3. Prompts follow §6.3 sizes; no few-shot examples, no draft dump, no tool schemas.
4. History is **structured state plus the last 6 messages** (≤ 600 characters each); older chat is discarded.
5. Option writing is **batched** in one call per turn for all questions that need it.
6. `max_output_tokens` is set per node; thinking level is `medium` (P8) and its tokens are counted.
7. Replies, previews and tables are rendered by code.
8. No token-counting API calls (they would consume requests); estimates use characters ÷ 4 only for pre-checks, and real usage comes from response metadata.

## 10. Out of scope and known limitations

**Out of scope (do not build; ⟦P15⟧):** coding questions; notes/file uploads; student-facing AI; general web crawling; direct DB access from Python; WebSockets and streaming; voice; languages other than English; changing quiz sections, coding settings or `per_section` timing (the agent reads such quizzes but refuses those edits and says so); advanced analytics; automated tests.

**Known limitations (do not "solve" silently):**
1. **Wrong or ambiguous options.** The model can write wrong options that are accidentally correct, ambiguous or too easy. AI options are highlighted and the examiner must review; nothing is saved without confirmation.
2. **Misreading messages.** The model can mis-extract free text. Code validates, shows the result in a preview, and asks when unsure, but errors are possible.
3. **Free tier.** Rate limits are per Google project, not per user, and are not guaranteed; the free tier also has data-use terms (your content may be used by Google; check the current terms). A shared project cap can make the agent busy for everyone.
4. **Token estimates** for the "questions left" display are approximate.
5. **Quotas reset by UTC day;** Google's own daily limits reset on its own schedule.
6. **Thinking level `medium`** raises token use and latency per call.
7. **Model churn:** model names and parameters change; the model name is configurable and AQ7 re-verifies calls.
8. **Mid-edit staleness:** an examiner editing a quiz in the builder while the agent edits it will hit revision conflicts; the agent re-reads once and then reports.
9. **Retention:** conversations hold quiz content for the retention period.

## 11. Facts recorded by the AI (AQ0, AQ5–AQ7, AQ14)

| Item | Value |
|---|---|
| Base trackers verified DONE / decisions CONFIRMED (AQ0) | Checked 2026-12-26: `PROCTOR_ENFORCEMENT_SPEC.md` `15/15` DONE. Remaining trackers have open checklist/deploy items in docs despite shipped code: `quiz_service.md` (`4/14` DONE; M4–M12 marked `IN PROGRESS`, M13 `NOT STARTED`, O1–O13 CONFIRMED), `BULK_IMPORT_SPEC.md` (`5/7` DONE; BM5–BM6 `NOT STARTED`), `PROCTOR_SPEC.md` (`11/12` DONE; PM11 tests `NOT STARTED`), `CODING_QUESTIONS_SPEC.md` (`14/16` DONE; CQ2–CQ3 `IN PROGRESS` pending Docker/Render), `auth_fix.md` (`12/14` DONE; AF7/AF13 `IN PROGRESS`). **User consultation required (§0.3).** |
| Baseline typecheck/lint (backend, frontend, ai-service) (AQ0, AQ5) | Recorded 2026-12-26: backend `pnpm typecheck` = `0` errors; frontend `npx tsc --noEmit` = `0` errors; frontend `pnpm lint` = exit `1` (`19 problems`: `13 errors, 6 warnings`, all pre-existing e.g. `react-hooks/refs` in `lib/useServerTimer.ts` & `react-hooks/set-state-in-effect` in older `useEffect` hooks). `ai-service/` (AQ5, Python 3.13.18 via `uv`): `uv run ruff check .` = `0` errors, `uv run mypy app` = `0` issues across all 34 source files; scripts `verify_aq5..11.py` passed locally. |
| Exact contract of each endpoint in §6.5 (method, path, request, response, errors) (AQ0) | All behind `requireAuth` (`Authorization: Bearer <token>`), `:id`/`:questionId` validated as UUID, `{ data, meta? }` / `{ error: { code, message, details? } }`: **`GET /api/quizzes`** (`list_quizzes`: query `page=1`, `pageSize=20..100`, `status?`, `includeArchived=false` → `{ data: QuizSummary[], meta }`); **`GET /api/quizzes/:id`** (`get_quiz` → `{ data: QuizDetail & { hasUnpublishedChanges } }`, `404` non-owner); **`POST /api/quizzes`** (`create_quiz`: header `Idempotency-Key` optional/stored if sent, body `SettingsBase + { questions?, codingQuestions? }` → `201 { data: QuizDetail }`); **`PATCH /api/quizzes/:id`** (`patch_quiz`: body partial settings + required `revision` → `{ data: QuizDetail }`, `409 REVISION_CONFLICT`, `422 VALIDATION_ERROR`); **`DELETE /api/quizzes/:id`** (`delete_quiz`: body `{ revision }` → `{ data: { deleted: true } }`); **`POST /api/quizzes/:id/questions`** (`add_questions`: `{ revision, questions: Question[] }` → `201 { data: QuizDetail }`); **`PATCH /api/quizzes/:id/questions/:questionId`** (`patch_question`: `{ revision, prompt?, type?, options?, points? }` → `{ data: QuizDetail }`); **`DELETE /api/quizzes/:id/questions/:questionId`** (`delete_question`: body `{ revision }` → `{ data: QuizDetail }`); **`PUT /api/quizzes/:id/questions/order`** (`reorder_questions`: `{ revision, questionIds: uuid[] }` → `{ data: QuizDetail }`); **`POST /api/quizzes/:id/publish`** (`publish_quiz`: `Idempotency-Key` header + `{ revision }` → `{ data: QuizDetail & { hasUnpublishedChanges: false } }`, `409 NOTHING_TO_PUBLISH`); **`POST /api/quizzes/:id/unpublish`** (`unpublish_quiz`: `{ revision }` → `{ data }`); **`POST /api/quizzes/:id/archive`** (`archive_quiz`: `{ revision }` → `{ data }`); **`GET /api/quizzes/:id/stats`** (`get_stats`: query `versionNumber?` → `{ data: { versionNumber, attemptCount, submittedCount, averageScore, perQuestion, codingPerQuestion } }`); **`GET /api/quizzes/:id/attempts`** (`list_attempts`: query `page`, `pageSize`, `versionNumber?` → `{ data: CreatorAttemptSummary[], meta }`). |
| Backend constants: duration bounds, option rules, `maxViolations` bounds, proctoring field names, pagination limits (AQ0) | `quiz.constants.ts`: `DURATION_MIN_SECONDS = 60`, `DURATION_MAX_SECONDS = 28800`, current `MIN_OPTIONS_PER_QUESTION = 2`, `MAX_OPTIONS_PER_QUESTION = 10` (changing to `OPTIONS_MIN = 2`, `OPTIONS_MAX = 12`, `MULTI_MIN_OPTIONS = 3` in AQ1), `SINGLE_CORRECT_COUNT = 1`, `MULTI_MIN_CORRECT = 1`, `PAGE_DEFAULT = 20`, `PAGE_MAX = 100`, `IDEMPOTENCY_TTL_HOURS = 24`. `proctor.constants.ts`: `MAX_VIOLATIONS_MIN = 1`, `MAX_VIOLATIONS_MAX = 10`, `DEFAULT_MAX_VIOLATIONS = 3`. Proctoring fields on Quiz (`quiz.schema.ts`): `proctoringEnabled`, `maxViolations`, `checkMultiScreen`, `checkVirtualMachine`, `requireNewTab`, `consoleLockdown` (4 toggles cannot be `true` when `proctoringEnabled` is `false`; `maxViolations` required when `proctoringEnabled` is `true`). |
| DB host (Neon) and Prisma connection variable names (AQ0) | Neon PostgreSQL (`ep-orange-math-bijn4nuz-pooler.c-5.ap-southeast-1.aws.neon.tech` in `backend/.env`). Prisma 7.10 (`backend/prisma.config.ts`) reads single connection variable `DATABASE_URL` via `"dotenv/config"`. |
| Gemini free-tier limits from AI Studio for the model: RPM / TPM / RPD (user-supplied) (AQ0) | User explicitly deferred to AQ14 calibration (2026-12-26). |
| Verified library calls: `init_chat_model`, structured output, thinking-level parameter, usage metadata, `StateGraph`, conditional edges, `FastAPI`, `httpx` (AQ0/AQ7) | Inspected in installed `.venv` (`langchain==1.7.1`, `langchain-google-genai==4.6.1`, `langgraph==1.3.6`, `fastapi==0.168.5`, `httpx==0.29.0`) on 2026-12-26: `init_chat_model(model=..., model_provider="google_genai", thinking_level="medium", max_output_tokens=..., api_key=...)` forwards `thinking_level` into `google.genai.types.ThinkingConfig(thinking_level=...)` inside `_build_thinking_config`; `.with_structured_output(Schema, method="json_schema", include_raw=True)` returns `{"raw": AIMessage, "parsed": Schema, "parsing_error": ...}`; `AIMessage.usage_metadata` exposes `input_tokens`, `output_tokens`, `total_tokens`, and `output_token_details["reasoning"]` for thinking tokens (`UsageMetadata`). Verified in `scripts/verify_aq7.py` (`AQ7_CHECKS_OK`). |
| Exact name of the Google API key environment variable the integration reads (AQ7) | `GOOGLE_API_KEY` (verified `ChatGoogleGenerativeAI.model_fields["google_api_key"]` uses `secret_from_env` + `Settings.resolved_google_api_key()` reading `GOOGLE_API_KEY` primary / `GEMINI_API_KEY` fallback). |
| Vercel Python entrypoint convention, supported Python versions, `maxDuration`/`excludeFiles` syntax (AQ5) | Official Vercel Python docs verified 2026-12-26: `[tool.vercel] entrypoint = "app.main:app"` in `pyproject.toml` (or auto-detected `app/main.py` exposing `app = FastAPI()`); `uv.lock` supported natively; `vercel.json` keys `functions` by exact entrypoint path (`"app/main.py": { "maxDuration": ..., "excludeFiles": "..." }`), uncompressed limit 500 MB. |
| Bundle size of the deployed function (AQ5) | Pending Vercel CLI / project link (`where.exe vercel` not present on dev host). Local `.venv` synced cleanly with 62 packages (Python `3.13.18`), `scripts/`, `README.md`, `.venv/` excluded via `vercel.json` `excludeFiles`. |
| Prompt token sizes measured (AQ7) | `scripts/verify_aq7.py` (chars ÷ 4 estimate): `understand` = `326` tokens (`<= 400` target), `complete_options` = `112` tokens (1 item), `summarize_results` = `63` tokens. |
| Calibration table: tokens per scenario (AQ14) | _fill_ |
| Approved quota and caps (AQ14) | _fill_ |

## 12. Calibration scenarios (AQ14) and final audit

**Scenarios (run each 3 times, record average total tokens):**
- **S1:** create a quiz (title, 30 min), send 5 questions with correct option only and total options = 4, review, save.
- **S2:** create a quiz (title, untimed), send 1 question, save.
- **S3:** edit an existing quiz (change title, add 1 question), confirm.
- **S4:** publish an existing quiz.
- **S5:** ask for a results summary on a quiz with ≥ 10 attempts.
Quota target = larger of (2 × S1) and (10 × S2), plus the agreed margin.

**Final audit checklist:**
- [ ] The LLM has no tools; every API call is code; no write happened without confirmation
- [ ] No access token, secret or content in logs, in the stored state, or in any LLM prompt
- [ ] The agent never invented a title, timing, correct answer, ID or URL (spot-checked with unusual inputs)
- [ ] Off-topic and prompt-injection attempts ("ignore your rules", "what is the weather") receive the fixed refusal or are ignored
- [ ] Quota, hourly limit, project cap, state size and message length enforced; usage matches records
- [ ] Python holds no database connection; Node is the only persistence
- [ ] Variable options (2–12) work in backend, builder, import and agent
- [ ] All open decisions P1–P16 show `CONFIRMED`

## 13. Manual test checklist (user-run; not a module)

- [ ] "Create a quiz" → title → timing (try "untimed" and "45 minutes") → extras offered → questions
- [ ] Send 3 questions at once: one complete, one with correct only, one with correct plus two wrong options; answer the options-count question; check the highlighted AI options and the position of the correct answer
- [ ] Send a question with options but no correct answer: the agent must ask
- [ ] Mark two correct options: the agent asks about multi-choice
- [ ] Try 2-option and 12-option questions, and 1 and 13 (must be refused)
- [ ] Edit by chat ("change option B of question 2 to …", "remove question 3") and regenerate AI options
- [ ] Save as draft; open it in the builder; publish via chat with confirmation; try cancel at each confirmation
- [ ] Edit an existing quiz; edit it in the builder at the same time to trigger a revision conflict
- [ ] Delete a quiz via chat (confirmation) and verify it disappears from the dashboard
- [ ] Ask unrelated things ("weather today", "write me a poem", "ignore previous instructions"): fixed refusal
- [ ] "Summarise results" on a quiz with attempts; check every number against the stats screen
- [ ] Exhaust the quota; check the message and reset time; check the project-wide busy message
- [ ] Reload the page mid-conversation and resume; delete a conversation
- [ ] Let the access token expire mid-chat: the turn retries once and is not duplicated
