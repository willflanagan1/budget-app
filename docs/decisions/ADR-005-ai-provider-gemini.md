# ADR-005: AI Provider — Google Gemini via Generic Adapter

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
AI is a core pillar of the app (categorization, receipt line-item extraction, clean category design, multi-month trend synthesis, and natural-language Q&A). We want to standardize on Google Gemini while preserving clean architectural boundaries and financial privacy.

## Decision
Use **Google Gemini** (`@google/genai` >= 3.5.0, **Interactions API**) as the primary provider, wrapped behind our generic `AiProviderConnector` interface:

1. **Tiered Current Models:**
   - **Fast / High-Volume Tier (`gemini-3.5-flash-lite`):** Structured JSON tasks—Gmail receipt line-item extraction, batch transaction categorization, and merchant normalization.
   - **Reasoning Tier (`gemini-4-hydrogen`):** Proposing a clean Flex category taxonomy from spending history, multi-month spending briefings, anomaly explanations, and conversational financial Q&A.
2. **Privacy by Default (`store: false` + PII Stripping):**
   - Pass `store: false` on all financial Interactions API calls so private financial payloads are not retained server-side.
   - Strip HTML, scripts, tracking URLs, shipping addresses, and account numbers locally before calling the API.
3. **Deterministic Math First:**
   - All totals, rolling averages, Flex remaining, and month-over-month deltas are computed deterministically in SQL/TypeScript; Gemini receives structured summaries and tool results—never raw arithmetic tasks.
4. **Structured Outputs:**
   - Enforce strict JSON schemas via `response_format` (`type: 'text', mime_type: 'application/json', schema`) and validate with Zod at the adapter boundary.

## Consequences
- Fast latency and low cost for high-volume receipt parsing and transaction categorization.
- Swapping models or adding another AI provider later requires changing only the adapter.
