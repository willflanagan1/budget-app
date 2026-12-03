import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const connections = sqliteTable('connections', {
  id: text('id').primaryKey(),
  connectorId: text('connector_id').notNull(), // e.g. 'simplefin', 'apple_card_csv', 'gmail', 'gemini'
  label: text('label').notNull(),
  encryptedCredentials: text('encrypted_credentials').notNull(),
  configJson: text('config_json').notNull().default('{}'),
  syncCursor: text('sync_cursor'),
  status: text('status').notNull().default('connected'), // 'connected' | 'error' | 'disconnected'
  lastSyncedAt: text('last_synced_at'),
  lastError: text('last_error'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const syncRuns = sqliteTable(
  'sync_runs',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id')
      .notNull()
      .references(() => connections.id, { onDelete: 'cascade' }),
    connectorId: text('connector_id').notNull(),
    status: text('status').notNull(), // 'running' | 'success' | 'error'
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    itemsSynced: integer('items_synced').notNull().default(0),
    errorMessage: text('error_message'),
  },
  (table) => [index('idx_sync_runs_conn').on(table.connectionId, table.startedAt)]
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id').references(() => connections.id, { onDelete: 'set null' }),
    externalId: text('external_id'),
    name: text('name').notNull(),
    type: text('type').notNull().default('checking'),
    balanceCents: integer('balance_cents').notNull().default(0),
    isClosed: integer('is_closed', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('uq_accounts_conn_ext').on(table.connectionId, table.externalId)]
);

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    groupName: text('group_name'),
    bucket: text('bucket').notNull().default('flex'), // 'income' | 'fixed' | 'savings' | 'flex' | 'transfer'
    isWatchlist: integer('is_watchlist', { mode: 'boolean' }).notNull().default(false),
    monthlyTargetCents: integer('monthly_target_cents'),
    externalId: text('external_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('uq_categories_ext').on(table.externalId)]
);

export const receipts = sqliteTable(
  'receipts',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id').references(() => connections.id, { onDelete: 'set null' }),
    rawMessageId: text('raw_message_id'),
    merchant: text('merchant').notNull(),
    orderId: text('order_id'),
    orderDate: text('order_date').notNull(),
    totalCents: integer('total_cents').notNull(),
    summary: text('summary').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('uq_receipts_raw_msg').on(table.rawMessageId)]
);

export const receiptItems = sqliteTable('receipt_items', {
  id: text('id').primaryKey(),
  receiptId: text('receipt_id')
    .notNull()
    .references(() => receipts.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  quantity: integer('quantity').notNull().default(1),
  unitPriceCents: integer('unit_price_cents').notNull(),
  suggestedCategory: text('suggested_category'),
});

export const transactions = sqliteTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id').references(() => connections.id, { onDelete: 'set null' }),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    postedDate: text('posted_date').notNull(),
    transactionDate: text('transaction_date').notNull(),
    budgetMonth: text('budget_month').notNull(),
    budgetMonthLocked: integer('budget_month_locked', { mode: 'boolean' }).notNull().default(false),
    amountCents: integer('amount_cents').notNull(),
    rawPayee: text('raw_payee').notNull(),
    cleanPayee: text('clean_payee').notNull(),
    memo: text('memo'),
    categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
    categorySource: text('category_source').notNull().default('uncategorized'),
    aiConfidence: real('ai_confidence'),
    isPending: integer('is_pending', { mode: 'boolean' }).notNull().default(false),
    isTransfer: integer('is_transfer', { mode: 'boolean' }).notNull().default(false),
    matchedReceiptId: text('matched_receipt_id').references(() => receipts.id, {
      onDelete: 'set null',
    }),
    parentTransactionId: text('parent_transaction_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_tx_conn_ext').on(table.connectionId, table.externalId),
    index('idx_tx_budget_month').on(table.budgetMonth),
    index('idx_tx_date').on(table.transactionDate),
  ]
);

export const budgetMonths = sqliteTable('budget_months', {
  budgetMonth: text('budget_month').primaryKey(), // YYYY-MM
  expectedIncomeCents: integer('expected_income_cents').notNull().default(0),
  fixedTargetCents: integer('fixed_target_cents').notNull().default(0),
  savingsTargetCents: integer('savings_target_cents').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const categoryRules = sqliteTable(
  'category_rules',
  {
    id: text('id').primaryKey(),
    matchPattern: text('match_pattern').notNull(), // lowercase substring match against raw/clean payee
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    cleanPayeeOverride: text('clean_payee_override'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('uq_rules_pattern').on(table.matchPattern)]
);

export const insightsCache = sqliteTable('insights_cache', {
  budgetMonth: text('budget_month').primaryKey(),
  headline: text('headline').notNull(),
  calloutsJson: text('callouts_json').notNull(),
  generatedAt: text('generated_at').notNull(),
});
