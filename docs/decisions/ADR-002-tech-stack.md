# ADR-002: Core Tech Stack & Database

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
We want a simple, cohesive, lightweight, fast tech stack that is web-first (PWA), easy to understand and maintain, and straightforward to wrap for mobile later without a rewrite.

## Decision
Standardize on **TypeScript end-to-end** in a clean **npm workspaces** monorepo (`apps/web`, `apps/api`, `packages/shared`):

- **Frontend (`apps/web`):**
  - `Vite` + `React` + `TypeScript`
  - `Tailwind CSS` + `shadcn/ui` (Radix primitives, owned source components) + `Lucide` icons
  - `TanStack Query` (data fetching/caching) + `TanStack Table` (transaction ledgers) + `Recharts` (restrained charts)
  - `vite-plugin-pwa` for mobile home-screen install & caching; **Capacitor** ready for native iOS/Android later (`base: './'`, clean API client layer).
- **Backend (`apps/api`):**
  - `Hono` on Node.js + TypeScript (fast, lightweight, portable across local Node, Docker, Fly.io, Railway, etc.).
- **Shared (`packages/shared`):**
  - Shared domain types, Zod validation schemas, integer-cent money helpers, and Flex calculation logic.
- **Database:**
  - **SQLite / libSQL** via **Drizzle ORM**.
  - Runs as a local single-file SQLite database during local development, with a seamless path to cloud deployment (persistent SQLite volume or hosted Turso/libSQL) without ORM rewrites.

## Consequences
- Single language and shared validation schemas reduce cognitive overhead and bugs.
- Fast local startup and tiny runtime footprint.
- Monetary values are always stored as integer minor units (`amount_cents`).
