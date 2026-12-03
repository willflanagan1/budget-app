# Generic Integration Wrapper & Receipt Matching Architecture

**Goal:** Connect multiple banks, email inboxes, AI models, and future services through **one consistent, reusable plugin/connector framework** so adding a new integration never requires rewriting core app logic.

---

## 1. The Generic Integration Wrapper Pattern

Every external system is implemented as a self-contained **Connector** registered in a central **Connector Registry**.

### Core Layers

```text
[Core App / Domain Services]
             │
             ▼
  [Connector Registry & Runner]   <── Unified retries, rate-limiting, logging,
             │                        encrypted credentials, sync cursors, health checks
   ┌─────────┼──────────────┬──────────────────┐
   ▼         ▼              ▼                  ▼
[BankSync] [ReceiptSource] [AIProvider]   [Import/Export]
 Adapters     Adapters       Adapters        Adapters
   │            │              │                │
SimpleFIN    Gmail API      Gemini /         YNAB CSV /
Plaid        (Future:       Claude /         OFX / QFX
Teller       IMAP, Outlook) OpenAI / Ollama
```

### Base Connector Contract (Conceptual TypeScript Interface)

```ts
export type ConnectorCapability =
  | 'accounts.read'
  | 'transactions.read'
  | 'receipts.read'
  | 'ai.structured'
  | 'ai.chat';

export interface ConnectorContext {
  connectionId: string;
  credentials: Record<string, string>; // decrypted just-in-time by runner
  cursor?: string;                     // incremental sync state
  logger: Logger;
}

export interface Connector<TConfig = unknown> {
  readonly id: string;                 // e.g. 'simplefin', 'plaid', 'gmail'
  readonly name: string;
  readonly capabilities: readonly ConnectorCapability[];

  validateConfig(config: TConfig): Promise<ValidationResult>;
  healthCheck(ctx: ConnectorContext): Promise<HealthStatus>;
}
```

### Capability-Specific Extensions

- **`BankSyncConnector`**:
  - `fetchAccounts(ctx)` → returns normalized `ExternalAccount[]`
  - `fetchTransactions(ctx, { since, cursor })` → returns `{ transactions: ExternalTransaction[], nextCursor }`
- **`ReceiptSourceConnector`**:
  - `fetchReceipts(ctx, { since, query, cursor })` → returns normalized `RawReceiptMessage[]` (source ID, sender, subject, receivedAt, stripped body)
- **`AiProviderConnector`**:
  - `generateStructured<T>(prompt, schema)` → validated JSON via Zod
  - `chat(messages, tools)` → tool-capable responses

### Shared Infrastructure Handled by the Wrapper (Written Once)
- **Encrypted credential storage** (per connection, never exposed to frontend)
- **Sync runner & scheduling** (tracks `last_synced_at`, `cursor`, `status`, `error_message`)
- **Idempotency & deduplication** (external provider ID + connection ID composite unique keys)
- **Retries with exponential backoff & rate-limit handling**
- **Audit / sync log UI** so you can always see when each plugin last synced and whether anything needs re-auth.

---

## 2. Bank Sync Options (Modern Landscape for Personal Apps)

| Provider | Cost | Effort | Coverage | Best Fit |
| :--- | :--- | :--- | :--- | :--- |
| **SimpleFIN** | ~$1.50/mo | Very low (token + REST JSON) | Good (US/CA via MX/Plaid bridge) | **Best for personal/self-hosted apps.** Zero corporate approval; popular with Actual Budget & Buckets. |
| **Plaid** | Free dev tier (limited live items) | Medium (OAuth Link + webhooks) | Massive (~12,000+ institutions) | Great if you want free dev access or plan to ship publicly later. |
| **Teller** | Free dev tier / varies | Low–Medium (mTLS REST) | Major US banks (smaller credit union coverage) | Clean developer API if all your banks are supported. |
| **YNAB / CSV Importer** | Free | Trivial | Universal | Great day-1 bootstrap to load 3–6 months of history immediately. |

Because of our generic wrapper, **you don't have to bet everything on one bank provider**—you can start with CSV/YNAB import + SimpleFIN (or Plaid) and add another connector later if a specific bank isn't supported.

---

## 3. Online Order Matching Pipeline (Gmail → Amazon & Beyond)

Bank statements only show opaque strings like `AMZN MKTP US*2K4... $47.82`. Modern receipt-matching pipelines solve this in 4 clean stages:

### Stage 1: Targeted Ingestion (`GmailConnector`)
- OAuth 2.0 with least-privilege scope: `https://www.googleapis.com/auth/gmail.readonly`.
- Incremental sync using Gmail history IDs or date-window queries:
  - Example query: `(from:auto-confirm@amazon.com OR from:shipment-tracking@amazon.com OR from:digital-no-reply@amazon.com) newer_than:90d`
  - Designed generically so you can later add Target, Apple, DoorDash, Walmart, etc. by simply adding sender rules!

### Stage 2: Privacy-Safe Extraction
- Strip scripts, styles, tracking pixels, and shipping addresses locally.
- Pass only the compact order/item section to a fast, inexpensive LLM with a strict JSON schema:
  - `merchant`, `order_id`, `order_date`, `subtotal`, `tax`, `shipping`, `total_cents`, `items: [{ title, quantity, unit_price_cents, suggested_category }]`
- Store parsed orders in `receipts` and `receipt_items` tables (linked to `raw_message_id` for idempotency).

### Stage 3: Reconciliation / Matching Engine
Amazon charges are notorious for edge cases—the matching engine should explicitly handle them:
- **Date window:** Match bank transactions whose merchant matches Amazon within **`-2` to `+7` days** of the order/shipment email (cards are charged on shipment, not order placement).
- **Exact total match:** `bank_tx.amount_cents === receipt.total_cents` → High-confidence auto-link.
- **Split-shipment match:** Amazon splits one order into multiple shipments/charges. Check if `bank_tx.amount_cents` equals a subset sum of unlinked `receipt_items` (plus estimated tax) or matches a shipment confirmation email total.
- **Refund / return match:** Negative/credit Amazon transactions match against refund confirmation emails.
- **Confidence scoring & review queue:**
  - High confidence (≥ 90%): Auto-link and populate item summary.
  - Medium confidence: Surface a 1-click "Confirm match?" badge in the UI.

### Stage 4: Transaction Enrichment & Auto-Splitting
- In the transaction ledger, `AMZN MKTP US` automatically displays as e.g. **Amazon — USB-C Cable, Dog Treats (2 items)** with expandable line items.
- Optional 1-click **Split Transaction** if an order contains items from different categories (e.g., Groceries + Electronics).
