# 01 — Scope & Boundaries

**Status:** Enforced · **Applies to:** the entire repository

## Rule

- This repository is **full-stack**: a TypeScript/Express backend (`backend/`) and a
  Next.js frontend (`frontend/`). Both are in scope.
- The backend MUST expose **clean, documented HTTP APIs** that the frontend consumes.
  Design endpoints and response shapes so the frontend can integrate without backend changes.
- The frontend MUST NOT contain business logic — authorization, scoring, timing, and
  eligibility checks live in the backend service layer only.
- Anything a browser needs MUST be reachable through an API response — never by having
  client JavaScript read server-managed state such as the `visitor_id` cookie.

## Why

The product now includes both a backend API and a Next.js frontend. Keeping the boundary
clean prevents accidental coupling and keeps the API contract explicit.

## How it's implemented

- The visitor cookie is `HttpOnly`; the frontend never reads it directly.
- CORS is configured with `credentials: true` so the frontend can send cookies.
- The frontend API client (`lib/api.ts`, created in M8) is the **only** place that calls
  `fetch` — no raw fetch calls in components or pages.

## Do

- Add endpoints, services, and repositories in `backend/src/`.
- Add pages, components, and hooks in `frontend/`.
- Document new endpoints in `backend/CLAUDE.md`.

## Don't

- Don't put business logic (scoring, eligibility, auth) in frontend components.
- Don't return HTML pages or server-rendered views from the Express backend.
- Don't expose server-only identifiers to client JS.
- Don't call `fetch` outside the single API client module in the frontend.
