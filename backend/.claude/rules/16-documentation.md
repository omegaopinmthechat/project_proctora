# 16 — Documentation (Keep `CLAUDE.md` Current)

**Status:** Enforced · **Applies to:** [`CLAUDE.md`](../../CLAUDE.md), `.claude/rules/**`

## Rule

- **[`CLAUDE.md`](../../CLAUDE.md) is a living document.** On **every** feature added
  or fix made, you MUST update it in the **same change** — this is a hard rule, not a
  courtesy.
- Each change MUST add an entry to the **Feature Journal** section of `CLAUDE.md`
  containing:
  - a short **title** and the **date** (absolute, e.g. `2026-09-13`),
  - **what** changed (feature/fix) and **why**,
  - **the fix / decisions the AI made** (the concrete choices, deviations, and
    trade-offs — this is explicitly what the product owner asked to be recorded),
  - **files touched**, and any **follow-ups**.
- If a change alters a rule's meaning, update the relevant file in
  [`.claude/rules/`](.) in the same change, and note it in the journal entry.
- If a change adds/changes/removes an endpoint, update the API table in both
  [`15-api-conventions.md`](15-api-conventions.md) and `CLAUDE.md`.
- Keep docs **truthful**: document what the code actually does now (including
  deviations from the original plan), not the aspiration. When behavior and a rule
  disagree, fix one of them — never leave them contradictory.

## Why

- The product owner explicitly requested a `CLAUDE.md` "that will be edited once every
  feature is added with the fix the AI did." The value is a durable, honest record of
  *why* the code looks the way it does and *what* the AI decided — so future work (by
  a human or an AI) doesn't have to reverse-engineer intent.
- Docs that drift are worse than no docs; tying updates to the same change that alters
  behavior is the only reliable way to keep them accurate.

## How it's implemented

- `CLAUDE.md` contains: project overview, request flow, directory map, data model, API
  reference, env vars, commands, key decisions, and the **Feature Journal**.
- The Feature Journal's first entry records the cookie-consent + anonymous-visitor
  tracking build, the deferred-auth seam, most-recent-wins reconciliation, and the
  mid-build deviations (sliding-expiration cookie; `patchConsent` change detection).

## Journal entry template

```md
### <YYYY-MM-DD> — <Title>

**Type:** feature | fix | refactor
**What & why:** <one or two sentences>
**AI decisions / fixes:** <the concrete choices, deviations, trade-offs>
**Files:** <paths>
**Follow-ups:** <none | list>
```

## Do

- ✅ Add a journal entry and update any affected rule/API table in the same change.
- ✅ Record deviations from the plan explicitly (the "fix the AI did").

## Don't

- ❌ Ship a feature/fix without touching `CLAUDE.md`.
- ❌ Describe intended behavior that the code doesn't yet implement.
- ❌ Let a rule file and the code contradict each other.
