# Architecture & Implementation Plan

> **Status:** Core Decisions Accepted ([ADR-001 through ADR-005](./decisions/README.md)). Ready for detailed Phase 1 planning and feature refinement before writing code.

---

## 1. Accepted Stack & Repository Layout

Single language (**TypeScript**) end-to-end in a lightweight workspace monorepo:

```text
budget-app/
├── AGENTS.md                         # Project constitution & always-on agent rules
├── docs/                             # Living plans, guidelines, and ADRs
│   └── decisions/                    # Accepted ADRs (ADR-001..ADR-005)
├── packages/
│   └── shared/                       # Shared Zod schemas, domain types, integer-cent math, Flex calc
├── apps/
│   ├── api/                          # Hono (Node/TS) backend + Drizzle (SQLite/libSQL)
│   │   └── src/
│   │       ├── db/                   # Drizzle schema & migrations
│   │       ├── integrations/         # Generic Connector Registry, Runner & Adapters
│   │       │   ├── core/             # Base interfaces, encryption, retries, sync runner
│   │       │   ├── ynab/             # YNAB API + CSV bootstrap connector
│   │       │   ├── simplefin/        # Direct bank sync connector (Phase 2+)
│   │       │   ├── gmail/            # Gmail readonly receipt connector
│   │       │   └── gemini/           # Google Gemini AI connector (Flash + Pro tiers)
│   │       ├── services/             # Flex engine, receipt matcher, AI insights, rules engine
│   │       └── routes/               # Typed Hono HTTP routes + auth middleware
│   └── web/                          # Vite + React + Tailwind + shadcn/ui (PWA → Capacitor)
│       └── src/
│           ├── components/           # Utilitarian UI primitives & domain components
│           ├── features/             # Budget (Flex), Ledger, Receipts, Insights, Connections
│           └── lib/                  # Typed API client & TanStack Query hooks
└── data/                             # Local gitignored SQLite DB (dev only)
```

---

## 2. Core Domain Data Model (High-Level)

All monetary columns use **integer cents** (`amount_cents`, signed: negative = outflow, positive = inflow).

- `connections` — Configured plugin instances (`connector_id`, encrypted credentials, sync cursor, `last_synced_at`, status).
- `sync_runs` — Audit trail of every sync job (items fetched, errors, duration).
- `accounts` — Checking, savings, credit cards synced from `YnabConnector` or future bank connectors.
- `categories` — Category list + Flex bucket assignment (`income` | `fixed` | `savings` | `flex` | `transfer`) + `is_watchlist` flag & optional monthly target.
- `transactions` — Normalized financial ledger (`external_id`, `account_id`, `posted_date`, `transaction_date`, `budget_month`, `amount_cents`, `raw_payee`, `clean_payee`, `category_id`, `category_source` (`rule` | `ai` | `user` | `ynab`), `ai_confidence`, `matched_receipt_id`, `parent_transaction_id` for splits).
- `category_rules` — Fast deterministic rules learned from user overrides (runs before Gemini).
- `receipts` & `receipt_items` — Parsed orders from Gmail (`merchant`, `order_id`, `order_date`, `total_cents`, line items with `title`, `qty`, `unit_price_cents`, `suggested_category`).
- `budget_months` — Monthly Flex configuration (`expected_income_cents`, fixed items, sinking fund contributions, computed Flex pool).
- `insights` — Generated multi-month anomaly & trend findings with structured citations back to transaction IDs.

---

## 3. Utilitarian App Surfaces (4 Focused Views)

Following [docs/02-design-guidelines.md](./02-design-guidelines.md) (zero vanity metrics, every pixel earns its place):

1. **Budget (Home)**
   - **Flex Remaining + Pace Bar** (e.g., *\$640 left of \$1,800 Flex — 9 days left, on pace*).
   - **Watchlist Categories** (only the 2–3 categories you explicitly pinned).
   - **Needs Attention Queue** (unmatched Amazon charges, low-confidence AI categorizations, or upcoming Fixed bills).
   - **Latest Notable AI Callout** (1–2 real, actionable findings—hidden if nothing unusual happened).
2. **Transactions (Ledger)**
   - Opens straight into a fast, searchable, filterable TanStack Table (`⌘K` friendly).
   - Amazon / enriched rows display actual purchased items inline; clicking opens a slide-over detail drawer with raw bank info, itemized Gmail receipt, category override (with "Remember rule"), and 1-click split.
3. **Insights (AI + Multi-Month Trends)**
   - Deterministic 3–6 month category trend breakdown (click any bar/row to filter the underlying transactions).
   - Gemini-synthesized monthly briefing + anomaly breakdown (recurring creep, category shifts).
   - Clean **"Ask Your Money"** query bar backed by read-only database tools.
4. **Connections (Plugins)**
   - Unified view of all connectors (`YNAB`, `Gmail`, `Gemini`, future `SimpleFIN` / `Plaid`) with status, manual "Sync Now" trigger, retroactive date backfill, and sync log.

---

## 4. Phased Build Roadmap

- **Phase 1 — Scaffold, Core Ledger & YNAB Bootstrap**
  - Set up monorepo (`apps/web`, `apps/api`, `packages/shared`), Drizzle/SQLite schema, and utilitarian app shell.
  - Build the **Generic Connector Core** (`ConnectorRegistry`, `SyncRunner`, encrypted credential store).
  - Build `YnabConnector` (YNAB Personal Access Token API + CSV fallback) to immediately pull your last several months of real transactions.
  - Build the **Flex Budgeting** home view + **Transactions Ledger**.
- **Phase 2 — Gmail Connector & Retroactive Amazon Order Matching**
  - Build `GmailConnector` (`gmail.readonly` OAuth) + PII-stripping HTML sanitizer.
  - Build `GeminiConnector` (`@google/genai`) with Flash structured output to extract Amazon order/shipment line items.
  - Run retroactive backfill against your imported YNAB Amazon transactions + build the 1-click match confirmation and split-transaction drawer.
- **Phase 3 — AI Categorization & Multi-Month Insights**
  - Rules-first + Gemini Flash categorization pipeline with user-override learning.
  - Deterministic SQL trend/anomaly calculator + Gemini Pro monthly briefings and read-only tool-calling Q&A ("Ask Your Money").
- **Phase 4 — Direct Bank Sync & Cloud/Mobile Deployment**
  - Add `SimpleFinConnector` (or `PlaidConnector`) behind the exact same `BankSyncConnector` interface so you can leave YNAB whenever ready.
  - Enable owner auth (Google OAuth / Passkey) and deploy to cloud + polish PWA (and optional Capacitor mobile wrapper).
