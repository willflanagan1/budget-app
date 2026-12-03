# ADR-006: Cloud Deployment (Railway), Single-Owner Google Sign-In & Automated Sync Pipeline

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

With SimpleFIN direct bank sync, Apple Card CSV import, Gmail Amazon receipt matching, and Google Gemini categorization working end-to-end locally, the app is ready to retire its YNAB bootstrap connector, automate background syncing/enrichment, and deploy to the cloud for everyday desktop & mobile PWA use.

## Decision

1. **Retire YNAB Connector:**
   - Remove `YnabConnector`, `/api/connections/ynab*` endpoints, and the YNAB UI card from Connections.
   - Delete the local `ynab` connection record while preserving all historical imported accounts and transactions (`ON DELETE SET NULL`).
2. **Automated 6-Hour Sync & Enrichment Pipeline:**
   - Run an in-process background scheduler inside `apps/api` every **6 hours** (`AUTO_SYNC_INTERVAL_HOURS=6`, 4 runs/day — well within SimpleFIN's 24 requests/day limit).
   - Each automated or manual **"Sync all"** cycle runs strictly in order with a single-flight lock:
     1. Connected bank sync connectors (`SimpleFIN`).
     2. Connected receipt source connectors (`Gmail`, with Gemini Flash extraction + receipt matching).
     3. Deterministic merchant rules + Gemini Flash categorization on any remaining uncategorized transactions (including newly matched Amazon receipts).
3. **Single-Container Hosting on Railway:**
   - Package the entire monorepo (`@budget/shared`, `@budget/api`, `@budget/web`) into a single lightweight Node 22 Docker container.
   - `apps/api` serves both `/api/*` and the compiled Vite PWA static bundle on the same origin and `PORT`, avoiding cross-origin cookie issues and minimizing hosting cost.
   - Persist SQLite (`budget.db`) on a Railway Volume mounted at `/data` (`DATABASE_URL=file:/data/budget.db`).
   - Supply `ENCRYPTION_KEY` via Railway environment variables so encrypted connector credentials stay portable and never live on disk in the image.
4. **Single-Owner Google Sign-In (`AUTH_MODE=google`):**
   - Local development (`AUTH_MODE=none` / unset) remains zero-friction.
   - In cloud mode (`AUTH_MODE=google`), enforce an allowlisted Google OAuth (`openid email profile`) sign-in matched against `ALLOWED_OWNER_EMAIL`.
   - Issue an HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax`, `Secure` (over HTTPS) session cookie with a 30-day TTL so mobile PWA sessions stay seamlessly signed in.

## Consequences

- Single ~\$5/mo Railway service with zero external database dependency and instant PWA mobile access.
- Fresh bank transactions, Amazon line items, and Gemini categories stay up to date automatically every 6 hours without manual clicks.
- All financial data and API routes are gated behind allowlisted Google authentication when exposed to the internet.
