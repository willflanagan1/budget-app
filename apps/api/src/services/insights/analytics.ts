import {
  isAmazonPayee,
  resolveTransactionBucket,
  type Category,
  type FlexBucket,
  type RecurringCharge,
  type RollingWindowDelta,
  type Transaction,
} from '@budget/shared';

export function isoDaysAgo(days: number, anchor: Date = new Date()): string {
  const d = new Date(anchor.getTime() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Pure deterministic recurring/subscription detector (unit-tested).
 * Identifies merchants appearing across >= 2 distinct months with consistent outflow amounts
 * (excluding erratic general retail like Amazon/groceries) and flags price increases (> 5%).
 */
export function detectRecurringCharges(
  txList: Transaction[],
  anchorDate: Date = new Date()
): RecurringCharge[] {
  const cutoff180 = isoDaysAgo(185, anchorDate);
  const cutoff75 = isoDaysAgo(75, anchorDate);

  const byMerchant = new Map<string, Transaction[]>();

  for (const tx of txList) {
    if (tx.isTransfer || tx.amountCents >= 0) continue;
    if (tx.transactionDate < cutoff180) continue;
    if (tx.categoryBucket === 'income' || tx.categoryBucket === 'transfer') continue;
    if (isAmazonPayee(tx.rawPayee || tx.cleanPayee)) continue;

    const key = tx.cleanPayee.trim().toLowerCase();
    if (!key || key === 'unknown payee') continue;
    const list = byMerchant.get(key) ?? [];
    list.push(tx);
    byMerchant.set(key, list);
  }

  const recurring: RecurringCharge[] = [];

  for (const [, txs] of byMerchant.entries()) {
    const sorted = [...txs].sort((a, b) => a.transactionDate.localeCompare(b.transactionDate));
    const distinctMonths = new Set(sorted.map((t) => t.budgetMonth)).size;
    if (distinctMonths < 2) continue;
    if (sorted.length / distinctMonths > 2.2) continue;

    const amounts = sorted.map((t) => Math.abs(t.amountCents));
    const sortedAmounts = [...amounts].sort((a, b) => a - b);
    const median = sortedAmounts[Math.floor(sortedAmounts.length / 2)]!;
    if (median < 200) continue;

    const tolerance = Math.max(Math.round(median * 0.15), 1000);
    const consistentCount = amounts.filter((a) => Math.abs(a - median) <= tolerance).length;
    if (consistentCount / amounts.length < 0.75) continue;

    const latest = sorted[sorted.length - 1]!;
    if (latest.transactionDate < cutoff75) continue;

    let priceChangePercent: number | null = null;
    if (sorted.length >= 2) {
      const earlier = amounts.slice(0, -1).sort((a, b) => a - b);
      const earlierMedian = earlier[Math.floor(earlier.length / 2)]!;
      const latestAmt = Math.abs(latest.amountCents);
      if (earlierMedian > 0) {
        const pct = Math.round(((latestAmt - earlierMedian) / earlierMedian) * 100);
        if (Math.abs(pct) >= 5) {
          priceChangePercent = pct;
        }
      }
    }

    recurring.push({
      merchant: latest.cleanPayee,
      categoryId: latest.categoryId,
      categoryName: latest.categoryName ?? null,
      estimatedMonthlyCents: Math.abs(latest.amountCents),
      latestAmountCents: Math.abs(latest.amountCents),
      occurrences: sorted.length,
      distinctMonths,
      lastChargedDate: latest.transactionDate,
      priceChangePercent,
    });
  }

  return recurring.sort((a, b) => b.estimatedMonthlyCents - a.estimatedMonthlyCents);
}

/**
 * Pure deterministic rolling 30-day vs prior 30-day category comparison (unit-tested).
 * Eliminates early-month cliff distortion (e.g. Day 3 of a new month).
 */
export function computeRolling30DayComparison(
  txList: Transaction[],
  allCategories: Category[],
  anchorDate: Date = new Date()
): {
  rolling30FlexCents: number;
  prior30FlexCents: number;
  rollingDeltas: RollingWindowDelta[];
} {
  const todayIso = isoDaysAgo(0, anchorDate);
  const last30Start = isoDaysAgo(29, anchorDate);
  const prior30Start = isoDaysAgo(59, anchorDate);

  const catById = new Map(allCategories.map((c) => [c.id, c]));
  const byCat = new Map<
    string,
    {
      categoryId: string | null;
      categoryName: string;
      bucket: FlexBucket;
      last30: number;
      prior30: number;
    }
  >();

  let rolling30FlexCents = 0;
  let prior30FlexCents = 0;

  for (const tx of txList) {
    if (tx.isTransfer) continue;
    if (tx.transactionDate < prior30Start || tx.transactionDate > todayIso) continue;

    const cat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
    const bucket = resolveTransactionBucket(cat?.bucket, tx.amountCents);
    if (bucket === 'income' || bucket === 'transfer') continue;

    const netOutflow = -tx.amountCents;
    const isLast30 = tx.transactionDate >= last30Start;

    if (bucket === 'flex') {
      if (isLast30) rolling30FlexCents += netOutflow;
      else prior30FlexCents += netOutflow;
    }

    const key = cat?.id ?? '__uncategorized__';
    const entry = byCat.get(key) ?? {
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? 'Uncategorized',
      bucket,
      last30: 0,
      prior30: 0,
    };

    if (isLast30) entry.last30 += netOutflow;
    else entry.prior30 += netOutflow;
    byCat.set(key, entry);
  }

  const rollingDeltas: RollingWindowDelta[] = Array.from(byCat.values())
    .map((e) => {
      const deltaCents = e.last30 - e.prior30;
      const deltaPercent = e.prior30 > 0 ? Math.round((deltaCents / e.prior30) * 100) : null;
      return {
        categoryId: e.categoryId,
        categoryName: e.categoryName,
        bucket: e.bucket,
        last30DaysCents: e.last30,
        prior30DaysCents: e.prior30,
        deltaCents,
        deltaPercent,
      };
    })
    .filter((d) => d.last30DaysCents > 0 || d.prior30DaysCents > 0)
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents));

  return { rolling30FlexCents, prior30FlexCents, rollingDeltas };
}
