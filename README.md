# Ledger

A personal, AI-forward budgeting web application built around **Flex Budgeting**—designed as a calm, utilitarian financial tool without zero-based envelope busywork or vanity metrics.

## Core Capabilities

- **Flex Budgeting (Clean Monthly Reset):** Calculates one clear number each month (`Expected Income - Fixed Bills - Savings = Flex`), paired with a day-of-month pace bar and optional pinned watchlists.
- **3-Date Transaction Ledger:** Tracks `postedDate`, `transactionDate`, and `budgetMonth` independently, with 1-click month-boundary shifting for early/late-posting charges.
- **Direct Bank Sync & CSV Import:** Connects to checking, savings, credit card, and investment accounts via SimpleFIN Bridge (read-only), plus drag-and-drop Apple Card CSV statement import with cross-connector deduplication.
- **Amazon Receipt Enrichment:** Pulls Amazon order emails via least-privilege `gmail.readonly` OAuth, strips PII locally, extracts line items with Google Gemini, matches them onto card charges, and supports 1-click transaction splitting.
- **AI Categorization & Insights:** Rules-first + Gemini Flash categorization, deterministic 30-day rolling deltas, recurring subscription & price-hike detection, cached monthly briefings, and read-only tool-backed Q&A ("Ask Your Money").
- **Automated Background Sync:** Built-in 6-hour single-flight pipeline (`SimpleFIN -> Gmail receipts -> Gemini categorization`) plus 1-click manual sync.
- **Cloud-Ready Single-Owner Auth:** Zero-friction local dev (`AUTH_MODE=none`) and allowlisted Google Sign-In (`AUTH_MODE=google`) with signed `HttpOnly` session cookies for cloud PWA hosting.

## Tech Stack

- **Monorepo:** TypeScript + npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Backend:** Hono (Node 22), Drizzle ORM, SQLite / libSQL
- **Frontend:** Vite, React 19, Tailwind CSS v4, TanStack Query & Table, Recharts, `vite-plugin-pwa`
- **AI:** Google Gemini via `@google/genai` Interactions API (`store: false`)

## Project Structure

```text
budget-app/
├── packages/shared/       # Zod schemas, integer-cent money math, bucket & Flex calculators
├── apps/api/
│   └── src/
│       ├── db/            # Drizzle schema & SQLite client
│       ├── integrations/  # Generic connector registry, sync runner, SimpleFIN, Apple Card, Gmail, Gemini
│       ├── middleware/    # Single-owner auth boundary
│       ├── routes/        # Domain HTTP routes (auth, budget, transactions, categories, ai, insights, connections)
│       └── services/      # Flex summaries, receipt matching, category redo, insights, 6h auto-sync scheduler
├── apps/web/
│   └── src/
│       ├── components/    # Shared UI primitives, drawers, modals, login gate
│       ├── features/      # Budget, Transactions, Insights, Connections
│       └── lib/           # Typed API client, centralized TanStack Query keys, theme
└── docs/                  # Architecture plans, design guidelines, deployment guide, and ADRs
```

## Local Development

Requirements: Node.js 22+ and npm.

```bash
# Install dependencies across workspaces
npm install

# Run API (http://localhost:3001) and Web (http://localhost:5173) together
npm run dev
```

Local data is stored in `./data/budget.db` (gitignored), and connector credentials are encrypted at rest with AES-256-GCM using an auto-generated local dev key in `./data/.dev-encryption-key`.

### Scripts

```bash
npm run typecheck   # TypeScript check across shared, api, and web
npm test            # Run Vitest unit & integration suite
npm run build       # Production build (shared + api + Vite PWA bundle)
```

## Cloud Deployment (Railway)

The repository includes a multi-stage `Dockerfile`, `railway.json`, and `.env.example` for deploying as a single container serving both `/api/*` and the compiled PWA on one HTTPS origin with a persistent `/data` SQLite volume.

See [docs/05-railway-deployment.md](./docs/05-railway-deployment.md) for the step-by-step Railway setup, Google OAuth redirect URIs, and local database migration instructions.

## Architecture & Decisions

- [docs/01-architecture-plan.md](./docs/01-architecture-plan.md)
- [docs/02-design-guidelines.md](./docs/02-design-guidelines.md)
- [docs/03-integration-architecture.md](./docs/03-integration-architecture.md)
- [docs/04-budgeting-methodology.md](./docs/04-budgeting-methodology.md)
- [docs/decisions/README.md](./docs/decisions/README.md) (ADR-001 through ADR-006)
