# ADR-004: Bank Sync Strategy & YNAB Bootstrap

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
We want real historical spending data immediately (last several months) to validate Flex Budgeting, Amazon receipt matching, and AI insights—while keeping the architecture decoupled from any single financial provider.

## Decision
Implement our **Generic Connector Framework** (`BankSyncConnector`, `ReceiptSourceConnector`, `AiProviderConnector`) and roll out data sources in stages:

1. **Bootstrap Source — YNAB Connector (`ynab`):**
   - Implement a `YnabConnector` using YNAB’s official REST API v1 with a **Personal Access Token** behind the standard `BankSyncConnector` interface.
   - Immediately imports historical accounts, transactions (with incremental `server_knowledge` delta sync), payees, and baseline categories.
   - Validates the generic connector pipeline end-to-end on Day 1.
2. **Direct Bank Sync (Next Stage) — SimpleFIN (or Plaid):**
   - Once ready to replace YNAB as the upstream bank aggregator, plug in a `SimpleFinConnector` (~\$1.50/mo, zero corporate approval) or `PlaidConnector` using the exact same interface—no changes to UI, ledger, or AI pipelines.
3. **Retroactive Receipt Enrichment — Gmail Connector (`gmail`):**
   - Because YNAB transactions lack itemized online order details, `GmailConnector` (`gmail.readonly`) will run both **retroactively** (backfilling the last 3–6 months of Amazon order/shipment emails to enrich imported YNAB Amazon charges) and **incrementally** going forward.

## Consequences
- Instant access to real multi-month spending history without waiting on bank aggregator onboarding.
- Historical Amazon charges imported from YNAB automatically gain itemized order details once Gmail is connected.
- Zero vendor lock-in to YNAB, SimpleFIN, or Plaid.
