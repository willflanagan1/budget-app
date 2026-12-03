# Project Constitution & Agent Guidelines

This repository is a personal, AI-forward budgeting application. **We plan first, decide explicitly, and build cleanly without scope creep or over-engineering.**

Every agent working in this workspace must follow these rules.

---

## 1. Guiding Principles (Living List)

1. **Web-first, mobile-ready**: Build a responsive web application first (PWA-capable) with a clean architecture that can later be wrapped for iOS/Android (e.g., via Capacitor) without a rewrite.
2. **Simple tech stack**: Prefer boring, cohesive, widely understood technologies (single language across the stack where possible). Avoid unnecessary microservices, complex state managers, or bleeding-edge abstractions.
3. **Clean, modern, utilitarian, non-"vibe-coded" aesthetic**: Design like a precision, utilitarian financial tool (Mercury, Stripe, Linear, Copilot Money). No neon gradients, glowing cards, random glassmorphism, bloated spacing, or vanity KPI/metric cards that don't drive a clear user decision. Every element on screen must earn its pixels. See [docs/02-design-guidelines.md](./docs/02-design-guidelines.md).
4. **Lightweight & fast**: Fast startup, minimal client bundle, crisp interactions, low infrastructure overhead, and snappy local/query performance.
5. **Generic integration wrapper**: All external systems (banks, email/receipts, AI providers, exports) must plug in behind reusable, typed adapter interfaces—never scattered directly across UI or business logic. See [docs/03-integration-architecture.md](./docs/03-integration-architecture.md).
6. **AI-forward insights**: AI is a first-class capability for transaction categorization, recurring pattern detection, multi-month trend analysis, and natural-language spending insights—never an afterthought bolted onto a static table.
7. **Order & receipt enrichment**: Generic merchant charges (e.g., `AMZN MKTP US`) are enriched by matching against external receipt sources (starting with Gmail inbox parsing) so every line item shows *what was actually bought*.
8. **Intuitive budgeting model**: Do **not** force zero-based budgeting (YNAB-style "assign every dollar"). Use a calmer, easier-to-understand model agreed upon in [docs/04-budgeting-methodology.md](./docs/04-budgeting-methodology.md).

---

## 2. Engineering & Workflow Guardrails

- **Plan before code**: Do not scaffold frameworks or install dependencies until the relevant architectural decision is marked `Accepted` in `docs/decisions/`.
- **Record decisions**: Any major choice (stack, DB, bank aggregator, budgeting model, AI provider, auth/hosting) gets a short Architecture Decision Record (ADR) in `docs/decisions/`.
- **Single source of truth for money**: Store monetary amounts in integer minor units (e.g., cents as integers) to prevent floating-point rounding bugs.
- **Strict boundaries**:
  - `integrations/` (connectors & wrappers) must never import UI code.
  - UI components must never talk directly to third-party APIs or raw credentials.
  - External API payloads must be normalized into internal domain models at the adapter boundary.
- **Security & financial privacy**:
  - Never commit secrets, OAuth tokens, API keys, or real financial/email exports.
  - Use least-privilege OAuth scopes (e.g., `gmail.readonly`).
  - Minimize PII before sending receipt or transaction text to external LLM APIs (strip addresses, account numbers, and personal identifiers).

---

## 3. Documentation Map

Read the relevant doc before proposing changes in its domain:

- [docs/01-architecture-plan.md](./docs/01-architecture-plan.md) — Researched options, proposed tech stack, and phased roadmap.
- [docs/02-design-guidelines.md](./docs/02-design-guidelines.md) — Visual design tokens, typography, layout, and anti-"vibe-coded" rules.
- [docs/03-integration-architecture.md](./docs/03-integration-architecture.md) — Generic connector wrapper contract, bank sync options, and Gmail/Amazon receipt matching pipeline.
- [docs/04-budgeting-methodology.md](./docs/04-budgeting-methodology.md) — Alternatives to zero-based budgeting and recommended model.
- [docs/decisions/README.md](./docs/decisions/README.md) — Accepted Architecture Decision Records (ADRs).
