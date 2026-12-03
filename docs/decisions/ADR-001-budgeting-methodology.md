# ADR-001: Budgeting Methodology — Flex Budgeting + Optional Watchlists

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
Zero-based budgeting (YNAB) requires manually assigning every dollar to granular categories and constantly reconciling envelopes. We want a calmer, more intuitive system that still preserves rich category-level visibility for AI insights.

## Decision
Adopt **Flex Budgeting** as the core budgeting model, enhanced with **Optional Category Watchlists**:

1. **Three Core Buckets (+ Income & Transfers):**
   - **Fixed (`fixed`):** Predictable monthly obligations (housing, utilities, insurance, subscriptions, debt minimums).
   - **Savings (`savings`):** Dedicated wealth-building & savings goals (House Fund, Emergency Savings, Investing).
   - **Flex (`flex`):** All everyday variable spending (groceries, dining, shopping, coffee, entertainment, travel) combined into **one primary monthly Flex target** with a real-time pace indicator.
2. **Formula (Clean Monthly Reset):**
   $$\text{Flex Budget} = \text{Expected Income} - \text{Fixed} - \text{Savings}$$
3. **Optional Watchlists:**
   - Users can pin 2–3 specific categories (e.g., *Dining Out*, *Amazon*) with soft monthly guardrails and pace lines without turning the whole budget into strict envelopes.
4. **Full Categorization Behind the Scenes:**
   - Every transaction is still categorized (rules + Gemini AI + receipt enrichment) so multi-month trend analysis and AI insights remain accurate.
5. **Clean Monthly Reset & End-of-Month Boundary Handling:**
   - Flex resets cleanly to a fresh slate every calendar month (no rollover carryover).
   - Every transaction tracks three dates: `posted_date` (immutable bank truth), `transaction_date` (real purchase date from bank authorization / pending first-seen / matched Gmail receipt `order_date`), and `budget_month` (`YYYY-MM`, independently overrideable).
   - Transactions in the month-boundary window (days 1–3 or 29–31) surface a 1-click **"Count in Previous / Next Month"** shift in the detail drawer (updating `budget_month` without touching bank sync dates).
   - Recurring Fixed bills/paychecks that drift across month boundaries due to weekends/holidays are pinned to their logical `budget_month`, and AI trend calculations incorporate rolling 30-day smoothing.

## Consequences
- Primary home view centers on a single utilitarian signal: **Flex Remaining + Pace** alongside upcoming bills and items needing attention.
- No envelope rollover bookkeeping or credit-card-payment category gymnastics.
