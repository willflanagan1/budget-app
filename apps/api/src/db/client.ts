import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { getAppConfig } from '../config.js';
import * as schema from './schema.js';

const { databaseUrl, databaseAuthToken } = getAppConfig();

if (databaseUrl.startsWith('file:')) {
  const filePath = databaseUrl.replace(/^file:/, '');
  mkdirSync(dirname(filePath), { recursive: true });
}

export const libsqlClient: Client = createClient({
  url: databaseUrl,
  authToken: databaseAuthToken,
});

export const db = drizzle(libsqlClient, { schema });

const INIT_STATEMENTS = [
  `PRAGMA foreign_keys = ON;`,
  `CREATE TABLE IF NOT EXISTS connections (
    id TEXT PRIMARY KEY,
    connector_id TEXT NOT NULL,
    label TEXT NOT NULL,
    encrypted_credentials TEXT NOT NULL,
    config_json TEXT NOT NULL DEFAULT '{}',
    sync_cursor TEXT,
    status TEXT NOT NULL DEFAULT 'connected',
    last_synced_at TEXT,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS sync_runs (
    id TEXT PRIMARY KEY,
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    connector_id TEXT NOT NULL,
    status TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    items_synced INTEGER NOT NULL DEFAULT 0,
    error_message TEXT
  );`,
  `CREATE INDEX IF NOT EXISTS idx_sync_runs_conn ON sync_runs(connection_id, started_at);`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL,
    external_id TEXT,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'checking',
    balance_cents INTEGER NOT NULL DEFAULT 0,
    is_closed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_conn_ext ON accounts(connection_id, external_id);`,
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    group_name TEXT,
    bucket TEXT NOT NULL DEFAULT 'flex',
    is_watchlist INTEGER NOT NULL DEFAULT 0,
    monthly_target_cents INTEGER,
    external_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_ext ON categories(external_id);`,
  `CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL,
    raw_message_id TEXT,
    merchant TEXT NOT NULL,
    order_id TEXT,
    order_date TEXT NOT NULL,
    total_cents INTEGER NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_receipts_raw_msg ON receipts(raw_message_id);`,
  `CREATE TABLE IF NOT EXISTS receipt_items (
    id TEXT PRIMARY KEY,
    receipt_id TEXT NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price_cents INTEGER NOT NULL,
    suggested_category TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    connection_id TEXT REFERENCES connections(id) ON DELETE SET NULL,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    external_id TEXT,
    posted_date TEXT NOT NULL,
    transaction_date TEXT NOT NULL,
    budget_month TEXT NOT NULL,
    budget_month_locked INTEGER NOT NULL DEFAULT 0,
    amount_cents INTEGER NOT NULL,
    raw_payee TEXT NOT NULL,
    clean_payee TEXT NOT NULL,
    memo TEXT,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    category_source TEXT NOT NULL DEFAULT 'uncategorized',
    ai_confidence REAL,
    is_pending INTEGER NOT NULL DEFAULT 0,
    is_transfer INTEGER NOT NULL DEFAULT 0,
    matched_receipt_id TEXT REFERENCES receipts(id) ON DELETE SET NULL,
    parent_transaction_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_tx_conn_ext ON transactions(connection_id, external_id);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_budget_month ON transactions(budget_month);`,
  `CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(transaction_date);`,
  `CREATE TABLE IF NOT EXISTS budget_months (
    budget_month TEXT PRIMARY KEY,
    expected_income_cents INTEGER NOT NULL DEFAULT 0,
    fixed_target_cents INTEGER NOT NULL DEFAULT 0,
    savings_target_cents INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS category_rules (
    id TEXT PRIMARY KEY,
    match_pattern TEXT NOT NULL,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    clean_payee_override TEXT,
    created_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_rules_pattern ON category_rules(match_pattern);`,
  `CREATE TABLE IF NOT EXISTS insights_cache (
    budget_month TEXT PRIMARY KEY,
    headline TEXT NOT NULL,
    callouts_json TEXT NOT NULL,
    generated_at TEXT NOT NULL
  );`,
];

export async function initializeDatabase(): Promise<void> {
  for (const sql of INIT_STATEMENTS) {
    await libsqlClient.execute(sql);
  }

  // Idempotent legacy data migrations for existing local SQLite databases
  await libsqlClient.execute(
    `UPDATE categories SET bucket = 'savings' WHERE bucket = 'savings_non_monthly'`
  );
  await libsqlClient.execute(
    `UPDATE transactions SET category_source = 'imported' WHERE category_source = 'ynab'`
  );
}
