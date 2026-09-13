# 01 — Scope & Boundaries

**Status:** Enforced · **Applies to:** the entire repository

## Rule

- This repository is **backend only**. You MUST NOT create, modify, scaffold, or
  discuss frontend code here — no React/Vue/Svelte, no HTML/CSS, no client-side JS,
  no bundlers, no frontend build tooling.
- The backend MUST expose **clean, documented HTTP APIs** that a separate frontend
  consumes later. Design endpoints and response shapes so a frontend can integrate
  without changes to the backend.
- Anything a browser needs (e.g. current consent state) MUST be reachable through an
  API response — never by having client JavaScript read server-managed state such as
  the `visitor_id` cookie.

## Why

The product owner scoped this work strictly to the backend. Frontend concerns are
handled elsewhere. Keeping the boundary clean prevents accidental coupling and keeps
the API contract explicit.

## How it's implemented

- The visitor cookie is `HttpOnly` (see [06-cookies.md](06-cookies.md)); the frontend
  never reads it. Consent values are returned by `GET /api/consent` and
  `GET /api/visitors/me` instead.
- CORS is configured with `credentials: true` so a real frontend on another origin
  can send the cookie, without any frontend code living here (see
  [15-api-conventions.md](15-api-conventions.md)).

## Do

- Add endpoints, services, and repositories.
- Document new endpoints in [`CLAUDE.md`](../../CLAUDE.md) and
  [15-api-conventions.md](15-api-conventions.md).

## Don't

- Don't add a `public/`, `client/`, or `web/` directory.
- Don't return HTML pages or server-rendered views.
- Don't expose server-only identifiers to client JS.
