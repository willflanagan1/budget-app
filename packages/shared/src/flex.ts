import { resolveTransactionBucket } from './buckets.js';
import {
  daysInBudgetMonth,
  formatBudgetMonthLabel,
  getCurrentBudgetMonth,
  getMonthBoundarySuggestion,
} from './dates.js';
import type {
  BucketBreakdownItem,
  BudgetMonthConfig,
  Category,
  FlexMonthSummary,
  NeedsAttentionItem,
  Transaction,
  WatchlistStatus,
} from './schemas.js';

const AMAZON_REGEX = /\b(amazon|amzn|amz\*)\b/i;
const AMAZON_NON_RETAIL_REGEX =
  /\b(prime\s*video|amazon\s*prime(?!\s*now)|audible|kindle|amazon\s*music|amazon\s*web\s*services|\baws\b|whole\s*foods)\b/i;

export function isAmazonPayee(payee: string): boolean {
  return AMAZON_REGEX.test(payee) && !AMAZON_NON_RETAIL_REGEX.test(payee);
}

/**
 * Pure Flex Budgeting calculator (ADR-001: Clean Monthly Reset).
 * Flex Budget = Expected Income - Fixed - Savings.
 */
export function calculateFlexSummary(params: {
  budgetMonth: string;
  config: BudgetMonthConfig;
  categories: Category[];
  transactions: Transaction[];
  now?: Date;
  /** Client local calendar date (YYYY-MM-DD) so UTC servers never roll over early */
  todayIso?: string;
}): FlexMonthSummary {
  const { budgetMonth, config, categories, transactions, todayIso } = params;
  const now =
    todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
      ? new Date(
          Number(todayIso.slice(0, 4)),
          Number(todayIso.slice(5, 7)) - 1,
          Number(todayIso.slice(8, 10)),
          12
        )
      : (params.now ?? new Date());
  const totalDays = daysInBudgetMonth(budgetMonth);
  const currentMonth = getCurrentBudgetMonth(now);

  let dayOfMonth: number;
  if (budgetMonth < currentMonth) {
    dayOfMonth = totalDays;
  } else if (budgetMonth > currentMonth) {
    dayOfMonth = 0;
  } else {
    dayOfMonth = Math.min(now.getDate(), totalDays);
  }

  const daysRemaining = Math.max(totalDays - dayOfMonth, 0);
  const monthProgressRatio = totalDays > 0 ? dayOfMonth / totalDays : 0;

  const categoryById = new Map(categories.map((c) => [c.id, c]));

  let actualIncomeCents = 0;
  let fixedSpentCents = 0;
  let savingsSpentCents = 0;
  let flexSpentCents = 0;

  const spentByCategory = new Map<string, { spentCents: number; count: number }>();
  const needsAttention: NeedsAttentionItem[] = [];

  for (const tx of transactions) {
    if (tx.budgetMonth !== budgetMonth) continue;
    if (tx.isTransfer) continue;

    const category = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
    const bucket = resolveTransactionBucket(category?.bucket, tx.amountCents);

    if (bucket === 'transfer') continue;

    // Outflows are negative cents; refunds in an expense bucket reduce net spend.
    if (bucket === 'income') {
      actualIncomeCents += tx.amountCents;
    } else {
      const netOutflow = -tx.amountCents;
      if (bucket === 'fixed') {
        fixedSpentCents += netOutflow;
      } else if (bucket === 'savings') {
        savingsSpentCents += netOutflow;
      } else {
        flexSpentCents += netOutflow;
      }

      const key = category?.id ?? '__uncategorized__';
      const prev = spentByCategory.get(key) ?? { spentCents: 0, count: 0 };
      prev.spentCents += netOutflow;
      prev.count += 1;
      spentByCategory.set(key, prev);
    }

    // Collect genuinely actionable Needs Attention items
    if (!tx.categoryId && tx.amountCents < 0) {
      needsAttention.push({
        id: `uncat:${tx.id}`,
        kind: 'uncategorized',
        transactionId: tx.id,
        title: tx.cleanPayee,
        subtitle: 'Needs a category',
        amountCents: tx.amountCents,
        transactionDate: tx.transactionDate,
        budgetMonth: tx.budgetMonth,
      });
    } else if (
      tx.categorySource === 'ai' &&
      tx.aiConfidence !== null &&
      tx.aiConfidence < 0.75
    ) {
      needsAttention.push({
        id: `ai:${tx.id}`,
        kind: 'low_confidence_ai',
        transactionId: tx.id,
        title: tx.cleanPayee,
        subtitle: `Gemini suggested "${category?.name ?? 'Unknown'}" (${Math.round(tx.aiConfidence * 100)}% confidence)`,
        amountCents: tx.amountCents,
        transactionDate: tx.transactionDate,
        budgetMonth: tx.budgetMonth,
        categoryName: category?.name ?? null,
        aiConfidence: tx.aiConfidence,
      });
    } else if (
      tx.amountCents < 0 &&
      !tx.matchedReceiptId &&
      isAmazonPayee(tx.rawPayee || tx.cleanPayee)
    ) {
      needsAttention.push({
        id: `amzn:${tx.id}`,
        kind: 'unmatched_amazon',
        transactionId: tx.id,
        title: tx.cleanPayee,
        subtitle: 'Amazon charge without matched items — sync Gmail to enrich',
        amountCents: tx.amountCents,
        transactionDate: tx.transactionDate,
        budgetMonth: tx.budgetMonth,
      });
    }

    const boundary = getMonthBoundarySuggestion(tx.transactionDate, tx.budgetMonth);
    if (boundary && Math.abs(tx.amountCents) >= 2500) {
      needsAttention.push({
        id: `boundary:${tx.id}`,
        kind: 'boundary_date',
        transactionId: tx.id,
        title: tx.cleanPayee,
        subtitle: boundary.reason,
        amountCents: tx.amountCents,
        transactionDate: tx.transactionDate,
        budgetMonth: tx.budgetMonth,
        suggestedBudgetMonth: boundary.targetBudgetMonth,
      });
    }
  }

  const flexBudgetCents = Math.max(
    config.expectedIncomeCents - config.fixedTargetCents - config.savingsTargetCents,
    0
  );
  const flexRemainingCents = flexBudgetCents - flexSpentCents;
  const flexExpectedSpentByTodayCents = Math.round(flexBudgetCents * monthProgressRatio);
  const flexPaceDeltaCents = flexExpectedSpentByTodayCents - flexSpentCents;

  let flexPaceStatus: FlexMonthSummary['flexPaceStatus'];
  if (flexRemainingCents < 0) {
    flexPaceStatus = 'over_budget';
  } else if (flexPaceDeltaCents < -Math.max(Math.round(flexBudgetCents * 0.05), 2500)) {
    flexPaceStatus = 'over_pace';
  } else if (flexPaceDeltaCents > Math.max(Math.round(flexBudgetCents * 0.05), 2500)) {
    flexPaceStatus = 'under_pace';
  } else {
    flexPaceStatus = 'on_pace';
  }

  const dailyFlexAllowanceCents =
    daysRemaining > 0
      ? Math.round(Math.max(flexRemainingCents, 0) / daysRemaining)
      : Math.max(flexRemainingCents, 0);

  // Build pinned watchlists
  const watchlists: WatchlistStatus[] = categories
    .filter((c) => c.isWatchlist && c.monthlyTargetCents && c.monthlyTargetCents > 0)
    .map((c) => {
      const stats = spentByCategory.get(c.id) ?? { spentCents: 0, count: 0 };
      const target = c.monthlyTargetCents!;
      const percentUsed = target > 0 ? Math.round((stats.spentCents / target) * 100) : 0;
      const expected = target * monthProgressRatio;
      const paceStatus: WatchlistStatus['paceStatus'] =
        stats.spentCents > target
          ? 'over'
          : stats.spentCents > expected * 1.1
            ? 'ahead'
            : 'on_pace';
      return {
        categoryId: c.id,
        categoryName: c.name,
        spentCents: stats.spentCents,
        targetCents: target,
        percentUsed,
        paceStatus,
        transactionCount: stats.count,
      };
    })
    .sort((a, b) => b.percentUsed - a.percentUsed);

  const buildBreakdown = (
    bucket: 'fixed' | 'savings' | 'flex'
  ): BucketBreakdownItem[] => {
    const items: BucketBreakdownItem[] = [];
    for (const cat of categories) {
      if (cat.bucket !== bucket) continue;
      const stats = spentByCategory.get(cat.id);
      if (!stats && !cat.monthlyTargetCents) continue;
      items.push({
        categoryId: cat.id,
        categoryName: cat.name,
        spentCents: stats?.spentCents ?? 0,
        targetCents: cat.monthlyTargetCents,
        transactionCount: stats?.count ?? 0,
      });
    }
    if (bucket === 'flex') {
      const uncat = spentByCategory.get('__uncategorized__');
      if (uncat) {
        items.push({
          categoryId: null,
          categoryName: 'Uncategorized',
          spentCents: uncat.spentCents,
          targetCents: null,
          transactionCount: uncat.count,
        });
      }
    }
    return items.sort((a, b) => b.spentCents - a.spentCents);
  };

  return {
    budgetMonth,
    monthLabel: formatBudgetMonthLabel(budgetMonth),
    dayOfMonth,
    daysInMonth: totalDays,
    daysRemaining,
    monthProgressRatio,
    config,
    actualIncomeCents,
    fixedSpentCents,
    savingsSpentCents,
    flexBudgetCents,
    flexSpentCents,
    flexRemainingCents,
    flexExpectedSpentByTodayCents,
    flexPaceDeltaCents,
    flexPaceStatus,
    dailyFlexAllowanceCents,
    watchlists,
    fixedBreakdown: buildBreakdown('fixed'),
    savingsBreakdown: buildBreakdown('savings'),
    flexBreakdown: buildBreakdown('flex'),
    needsAttention: needsAttention.slice(0, 12),
  };
}
