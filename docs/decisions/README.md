# Architecture Decision Records (ADRs)

Every major architectural choice for this project is logged here once agreed upon. Agents must respect all `Accepted` ADRs and should not silently switch technologies or patterns without proposing a new ADR.

## Decisions Index

| ID | Decision | Status | Document |
| :--- | :--- | :--- | :--- |
| ADR-001 | Budgeting Methodology: Flex Budgeting + Optional Watchlists | `Accepted` | [ADR-001-budgeting-methodology.md](./ADR-001-budgeting-methodology.md) |
| ADR-002 | Core Tech Stack: Vite + React + Tailwind/shadcn + Hono + SQLite/Drizzle | `Accepted` | [ADR-002-tech-stack.md](./ADR-002-tech-stack.md) |
| ADR-003 | Hosting & Privacy: Local-First Dev, Cloud-Ready Architecture | `Accepted` | [ADR-003-hosting-and-privacy.md](./ADR-003-hosting-and-privacy.md) |
| ADR-004 | Data & Bank Sync: Generic Wrapper, YNAB API Bootstrap, Retroactive Gmail Enrichment, SimpleFIN Later | `Accepted` | [ADR-004-bank-sync-and-ynab-bootstrap.md](./ADR-004-bank-sync-and-ynab-bootstrap.md) |
| ADR-005 | AI Provider: Google Gemini via Generic Adapter (Tiered Models + Deterministic Math) | `Accepted` | [ADR-005-ai-provider-gemini.md](./ADR-005-ai-provider-gemini.md) |
| ADR-006 | Cloud Deployment (Railway), Single-Owner Google Sign-In & Automated Sync Pipeline | `Accepted` | [ADR-006-cloud-deploy-auth-and-auto-sync.md](./ADR-006-cloud-deploy-auth-and-auto-sync.md) |
