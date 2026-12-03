import { z } from 'zod';
import { BUDGET_MONTH_REGEX, ISO_DATE_REGEX } from './dates.js';

export const FlexBucketSchema = z.enum([
  'income',
  'fixed',
  'savings',
  'flex',
  'transfer',
]);
export type FlexBucket = z.infer<typeof FlexBucketSchema>;

export const CategorySourceSchema = z.enum(['imported', 'rule', 'ai', 'user', 'uncategorized']);
export type CategorySource = z.infer<typeof CategorySourceSchema>;

export const AccountSchema = z.object({
  id: z.string(),
  connectionId: z.string().nullable(),
  externalId: z.string().nullable(),
  name: z.string(),
  type: z.string(),
  balanceCents: z.number().int(),
  isClosed: z.boolean(),
});
export type Account = z.infer<typeof AccountSchema>;

export const CategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  groupName: z.string().nullable(),
  bucket: FlexBucketSchema,
  isWatchlist: z.boolean(),
  monthlyTargetCents: z.number().int().nullable(),
  externalId: z.string().nullable(),
});
export type Category = z.infer<typeof CategorySchema>;

export const TransactionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountName: z.string().optional(),
  externalId: z.string().nullable(),
  /** Official bank statement settlement date (immutable sync truth) */
  postedDate: z.string().regex(ISO_DATE_REGEX),
  /** Real purchase date (authorized / pending first-seen / receipt order date) */
  transactionDate: z.string().regex(ISO_DATE_REGEX),
  /** Logical budget month (YYYY-MM), overrideable independently of postedDate */
  budgetMonth: z.string().regex(BUDGET_MONTH_REGEX),
  /** Signed integer cents: negative = outflow, positive = inflow */
  amountCents: z.number().int(),
  rawPayee: z.string(),
  cleanPayee: z.string(),
  memo: z.string().nullable(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable().optional(),
  categoryBucket: FlexBucketSchema.nullable().optional(),
  categorySource: CategorySourceSchema,
  aiConfidence: z.number().nullable(),
  isPending: z.boolean(),
  isTransfer: z.boolean(),
  matchedReceiptId: z.string().nullable(),
  receiptSummary: z.string().nullable().optional(),
});
export type Transaction = z.infer<typeof TransactionSchema>;

export const BudgetMonthConfigSchema = z.object({
  budgetMonth: z.string().regex(BUDGET_MONTH_REGEX),
  expectedIncomeCents: z.number().int().nonnegative(),
  fixedTargetCents: z.number().int().nonnegative(),
  savingsTargetCents: z.number().int().nonnegative(),
});
export type BudgetMonthConfig = z.infer<typeof BudgetMonthConfigSchema>;

export const UpdateTransactionInputSchema = z.object({
  categoryId: z.string().nullable().optional(),
  budgetMonth: z.string().regex(BUDGET_MONTH_REGEX).optional(),
  cleanPayee: z.string().min(1).max(200).optional(),
  memo: z.string().max(1000).nullable().optional(),
  rememberRule: z.boolean().optional(),
  unlinkReceipt: z.boolean().optional(),
});
export type UpdateTransactionInput = z.infer<typeof UpdateTransactionInputSchema>;

export const CreateCategoryInputSchema = z.object({
  name: z.string().min(1, 'Category name is required').max(80),
  groupName: z.string().max(80).nullable().optional(),
  bucket: FlexBucketSchema,
  isWatchlist: z.boolean().optional(),
  monthlyTargetCents: z.number().int().nonnegative().nullable().optional(),
});
export type CreateCategoryInput = z.infer<typeof CreateCategoryInputSchema>;

export const UpdateCategoryInputSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  bucket: FlexBucketSchema.optional(),
  isWatchlist: z.boolean().optional(),
  monthlyTargetCents: z.number().int().nonnegative().nullable().optional(),
});
export type UpdateCategoryInput = z.infer<typeof UpdateCategoryInputSchema>;

export const ConnectGeminiInputSchema = z.object({
  apiKey: z.string().min(10, 'Gemini API key is required'),
  fastModel: z.string().optional(),
  reasoningModel: z.string().optional(),
});
export type ConnectGeminiInput = z.infer<typeof ConnectGeminiInputSchema>;

export const ConnectGmailOAuthInputSchema = z.object({
  clientId: z.string().min(10, 'Google OAuth Client ID is required'),
  clientSecret: z.string().min(6, 'Google OAuth Client Secret is required'),
  query: z.string().optional(),
});
export type ConnectGmailOAuthInput = z.infer<typeof ConnectGmailOAuthInputSchema>;

export const ConnectSimpleFinInputSchema = z.object({
  /** Either a Base64 SimpleFIN Setup Token OR an already-claimed https:// Access URL */
  setupTokenOrAccessUrl: z.string().min(16, 'SimpleFIN Setup Token is required'),
  sinceDate: z.string().regex(ISO_DATE_REGEX).optional(),
  autoCategorize: z.boolean().optional(),
});
export type ConnectSimpleFinInput = z.infer<typeof ConnectSimpleFinInputSchema>;

export const ProposedCategorySchema = z.object({
  name: z.string().min(1).max(60),
  groupName: z.string().min(1).max(60),
  bucket: FlexBucketSchema,
  isWatchlist: z.boolean().default(false),
  monthlyTargetCents: z.number().int().nonnegative().nullable().default(null),
  rationale: z.string().optional(),
});
export type ProposedCategory = z.infer<typeof ProposedCategorySchema>;

export interface ReceiptItemRecord {
  id: string;
  receiptId: string;
  title: string;
  quantity: number;
  unitPriceCents: number;
  suggestedCategory: string | null;
}

export interface ReceiptDetail {
  id: string;
  merchant: string;
  orderId: string | null;
  orderDate: string;
  totalCents: number;
  summary: string;
  items: ReceiptItemRecord[];
}

export const SplitTransactionInputSchema = z.object({
  splits: z
    .array(
      z.object({
        cleanPayee: z.string().min(1).max(200),
        amountCents: z.number().int(),
        categoryId: z.string().nullable(),
        memo: z.string().max(500).nullable().optional(),
      })
    )
    .min(2),
});
export type SplitTransactionInput = z.infer<typeof SplitTransactionInputSchema>;

export interface WatchlistStatus {
  categoryId: string;
  categoryName: string;
  spentCents: number;
  targetCents: number;
  percentUsed: number;
  paceStatus: 'on_pace' | 'ahead' | 'over';
  transactionCount: number;
}

export interface BucketBreakdownItem {
  categoryId: string | null;
  categoryName: string;
  spentCents: number;
  targetCents: number | null;
  transactionCount: number;
}

export interface NeedsAttentionItem {
  id: string;
  kind: 'boundary_date' | 'uncategorized' | 'unmatched_amazon' | 'low_confidence_ai';
  transactionId: string;
  title: string;
  subtitle: string;
  amountCents: number;
  transactionDate: string;
  budgetMonth: string;
  suggestedBudgetMonth?: string;
  categoryName?: string | null;
  aiConfidence?: number | null;
}

export interface FlexMonthSummary {
  budgetMonth: string;
  monthLabel: string;
  dayOfMonth: number;
  daysInMonth: number;
  daysRemaining: number;
  monthProgressRatio: number;
  config: BudgetMonthConfig;
  actualIncomeCents: number;
  fixedSpentCents: number;
  savingsSpentCents: number;
  flexBudgetCents: number;
  flexSpentCents: number;
  flexRemainingCents: number;
  flexExpectedSpentByTodayCents: number;
  /** Positive means under pace (good), negative means spending faster than pace */
  flexPaceDeltaCents: number;
  flexPaceStatus: 'under_pace' | 'on_pace' | 'over_pace' | 'over_budget';
  dailyFlexAllowanceCents: number;
  watchlists: WatchlistStatus[];
  fixedBreakdown: BucketBreakdownItem[];
  savingsBreakdown: BucketBreakdownItem[];
  flexBreakdown: BucketBreakdownItem[];
  needsAttention: NeedsAttentionItem[];
}

export interface ConnectorInfo {
  id: string;
  name: string;
  kind: 'bank_sync' | 'receipt_source' | 'ai_provider';
  status: 'connected' | 'disconnected' | 'error' | 'planned';
  connectionId: string | null;
  label: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  config?: Record<string, unknown>;
  phaseNote?: string;
}

export interface SyncRunRecord {
  id: string;
  connectionId: string;
  connectorId: string;
  status: 'running' | 'success' | 'error';
  startedAt: string;
  finishedAt: string | null;
  itemsSynced: number;
  errorMessage: string | null;
}

export interface CategoryMonthlyTrend {
  categoryId: string | null;
  categoryName: string;
  bucket: FlexBucket;
  months: Record<string, number>;
  averageCents: number;
  latestDeltaPercent: number | null;
}

export interface RecurringCharge {
  merchant: string;
  categoryId: string | null;
  categoryName: string | null;
  estimatedMonthlyCents: number;
  latestAmountCents: number;
  occurrences: number;
  distinctMonths: number;
  lastChargedDate: string;
  priceChangePercent: number | null;
}

export interface RollingWindowDelta {
  categoryId: string | null;
  categoryName: string;
  bucket: FlexBucket;
  last30DaysCents: number;
  prior30DaysCents: number;
  deltaCents: number;
  deltaPercent: number | null;
}

export interface BriefingCallout {
  severity: 'positive' | 'info' | 'attention';
  title: string;
  detail: string;
  categoryId: string | null;
  searchQuery: string | null;
}

export interface AiBriefing {
  budgetMonth: string;
  generatedAt: string;
  headline: string;
  callouts: BriefingCallout[];
}

export interface AskMoneyResponse {
  question: string;
  answer: string;
  toolsUsed: string[];
  citedTransactions: Array<{
    id: string;
    date: string;
    cleanPayee: string;
    amountCents: number;
    categoryName: string | null;
    receiptSummary: string | null;
  }>;
}

export interface InsightsOverview {
  anchorMonth: string;
  rolling30FlexCents: number;
  prior30FlexCents: number;
  rollingDeltas: RollingWindowDelta[];
  recurringCharges: RecurringCharge[];
  totalMonthlyRecurringCents: number;
  briefing: AiBriefing | null;
}

export interface SyncPipelineRunSummary {
  startedAt: string;
  finishedAt: string;
  trigger: 'scheduled' | 'manual';
  banksSynced: number;
  newTransactionsInserted: number;
  duplicatesSkipped: number;
  receiptsParsed: number;
  receiptsMatched: number;
  autoCategorized: number;
  errors: string[];
}

export interface AutoSyncStatus {
  enabled: boolean;
  intervalHours: number;
  isRunning: boolean;
  nextRunAt: string | null;
  lastRun: SyncPipelineRunSummary | null;
}

export interface AuthSessionInfo {
  authRequired: boolean;
  authenticated: boolean;
  email: string | null;
  name: string | null;
}
