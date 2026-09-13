# 07 — Consent

**Status:** Enforced · **Applies to:** `src/modules/consent/**`

## Rule

- **The database is the authoritative source of consent.** The client's view is
  advisory; the server always re-derives effective consent from stored records.
- Consent is **hybrid**: a **device-level** record keyed by `visitorId` (anonymous
  browser) and an **account-level** record keyed by `userId`. Account-level is the
  cross-device source of truth once a visitor is associated.
- Consent categories are stored as a validated **JSON `preferences` map**
  (`{ necessary, analytics, marketing, … }`). Categories are **extensible**: adding
  one is a change to `consent.constants.ts` + the zod schema (+ a `policyVersion`
  bump), **not** a DB migration.
- **`necessary` is always `true`** and cannot be turned off — enforce this in
  normalization, not just validation.
- The API MUST support **accepted / rejected / granular (partial)** decisions:
  - Full decision (`POST /api/consent`) records **all** optional categories.
  - Granular update (`PATCH /api/consent`) merges only the supplied categories.
- Every decision MUST be **appended to an audit log** (`ConsentEvent`) — consent is
  **never silently overwritten**. The current-state `ConsentRecord` is upserted **and**
  an event row is written, together in **one `$transaction`**.
- **Conflict policy = most-recent-wins, per category, by timestamp.** On association,
  device and account decisions are reconciled category-by-category; the newer
  `decidedAt` wins; `necessary` stays `true`.

## Why

- DB-authoritative consent is a compliance requirement: you must be able to prove what
  a user consented to and when, regardless of what a client claims.
- The append-only event log is the proof trail ("never silently overwrite").
- JSON preferences keep storage 1:1 with the granular API and make new categories
  cheap; zod at the edge stops the JSON from ever being arbitrary.
- Most-recent-wins is the locked conflict policy; doing it per-category (not
  whole-record) respects a user's latest intent for each purpose.

## How it's implemented

- `consent.constants.ts` — `CONSENT_CATEGORIES`, `OPTIONAL_CONSENT_CATEGORIES`,
  `CURRENT_POLICY_VERSION`.
- `consent.reconcile.ts` — **pure** functions: `defaultPreferences()`,
  `normalizePreferences()` (forces `necessary:true`, ignores unknown/non-boolean),
  `deriveStatus()` → `PENDING | ACCEPTED | REJECTED | PARTIAL`, and
  `reconcilePreferences()` (per-category newer-wins).
- `consent.schema.ts` — `fullConsentSchema` / `partialConsentSchema`, both
  `.strict()` so extra keys (e.g. a smuggled `userId`) are rejected (see
  [09-security.md](09-security.md), [12-validation.md](12-validation.md)).
- `consent.repository.ts` — `saveDecision` (upsert record + `createMany` events in a
  `$transaction`), `associateAndReconcile` (link visitor→user + reconcile + events in
  a `$transaction`), and latest-decision readers per visitor/user.
- `consent.service.ts` — `getConsent`, `setFullConsent`, `patchConsent`, `associate`
  (throws `ConflictError` if the visitor is already owned by a different user).

### Implementation note — `patchConsent` change detection (deviation)

`patchConsent` records an event for a category only when the supplied value is both
present **and different** from the current stored value
(`input[c] !== undefined && input[c] !== base[c]`). This keeps the audit log free of
no-op events while still logging every real change.

## Status derivation

| Optional categories | Status |
|---|---|
| no record yet | `PENDING` |
| all `true` | `ACCEPTED` |
| all `false` | `REJECTED` |
| mixed | `PARTIAL` |

## Do

- ✅ Add a category in `consent.constants.ts` + schema, bump `CURRENT_POLICY_VERSION`.
- ✅ Write the record and the event in the same transaction.

## Don't

- ❌ Trust the client's claimed consent without re-reading/writing the DB.
- ❌ Update `ConsentRecord` without appending a `ConsentEvent`.
- ❌ Allow `necessary:false` to be persisted.
- ❌ Add a boolean column per category (use the JSON map).
