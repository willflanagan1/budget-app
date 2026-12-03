# ADR-003: Hosting, Cloud Readiness & Privacy Model

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
Initial development and testing will happen locally for speed, with the goal of deploying to the cloud so the app is accessible from anywhere (especially on mobile).

## Decision
Build **local-first for dev, cloud-ready by architecture**:

1. **Strict Frontend/Backend Separation:**
   - All secrets, OAuth tokens, bank/YNAB API keys, and Gemini keys live exclusively on `apps/api` via environment variables / encrypted DB storage—never in the Vite bundle.
2. **Cloud-Portable Persistence:**
   - Use Drizzle + SQLite/libSQL so local dev uses a local file (`./data/budget.db`) while cloud deployment can run on a container with a persistent volume (e.g., Fly.io / Railway) or managed Turso/libSQL with zero code changes.
3. **Authentication Boundary:**
   - Put an auth middleware layer in place from the beginning:
     - Local dev mode: single local owner session (no friction).
     - Cloud deployment: enforce real authentication (e.g., Passkey / Google OAuth allowlisted to owner email + HTTP-only secure session cookies) before exposing to the public internet.
4. **Encrypted Secrets at Rest:**
   - Encrypt third-party connector credentials (YNAB token, SimpleFIN URL, Gmail OAuth refresh token) at rest using AES-256-GCM keyed by an environment master key.

## Consequences
- Zero cloud infra cost or DevOps friction during Phase 1–4.
- Moving to the cloud is a configuration & deployment step, not a refactor.
