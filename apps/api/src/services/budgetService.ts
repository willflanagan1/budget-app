import { desc, eq, inArray } from 'drizzle-orm';
import {
  BUCKET_ORDER,
  calculateFlexSummary,
  resolveTransactionBucket,
  shiftBudgetMonth,
  type BudgetMonthConfig,
  type Category,
  type CategoryMonthlyTrend,
  type FlexBucket,
  type FlexMonthSummary,
  type Transaction,
} from '@budget/shared';
import { db } from '../db/client.js';
import { accounts, budgetMonths, categories, receipts, transactions } from '../db/schema.js';

export async function getAllCategories(): Promise<Category[]> {
  const rows = await db.select().from(categories);
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      groupName: r.groupName,
      bucket: r.bucket as FlexBucket,
      isWatchlist: r.isWatchlist,
      monthlyTargetCents: r.monthlyTargetCents,
      externalId: r.externalId,
    }))
    .sort((a, b) => {
      const bucketDiff = (BUCKET_ORDER[a.bucket] ?? 99) - (BUCKET_ORDER[b.bucket] ?? 99);
      if (bucketDiff !== 0) return bucketDiff;
      return a.name.localeCompare(b.name);
    });
}

export async function getHydratedTransactions(budgetMonth?: string): Promise<Transaction[]> {
  const [txRows, accRows, catRows, recRows] = await Promise.all([
    budgetMonth
      ? db
          .select()
          .from(transactions)
          .where(eq(transactions.budgetMonth, budgetMonth))
          .orderBy(desc(transactions.transactionDate))
      : db.select().from(transactions).orderBy(desc(transactions.transactionDate)),
    db.select().from(accounts),
    db.select().from(categories),
    db.select().from(receipts),
  ]);

  const accById = new Map(accRows.map((a) => [a.id, a]));
  const catById = new Map(catRows.map((c) => [c.id, c]));
  const recById = new Map(recRows.map((r) => [r.id, r]));

  return txRows.map((t) => {
    const cat = t.categoryId ? catById.get(t.categoryId) : undefined;
    const acc = accById.get(t.accountId);
    const rec = t.matchedReceiptId ? recById.get(t.matchedReceiptId) : undefined;

    return {
      id: t.id,
      accountId: t.accountId,
      accountName: acc?.name,
      externalId: t.externalId,
      postedDate: t.postedDate,
      transactionDate: t.transactionDate,
      budgetMonth: t.budgetMonth,
      amountCents: t.amountCents,
      rawPayee: t.rawPayee,
      cleanPayee: t.cleanPayee,
      memo: t.memo,
      categoryId: t.categoryId,
      categoryName: cat?.name ?? null,
      categoryBucket: (cat?.bucket as FlexBucket) ?? null,
      categorySource: t.categorySource as Transaction['categorySource'],
      aiConfidence: t.aiConfidence,
      isPending: t.isPending,
      isTransfer: t.isTransfer,
      matchedReceiptId: t.matchedReceiptId,
      receiptSummary: rec?.summary ?? null,
    };
  });
}

async function resolveBudgetMonthConfig(
  budgetMonth: string,
  allCategories: Category[],
  monthTransactions: Transaction[]
): Promise<BudgetMonthConfig> {
  const [saved] = await db
    .select()
    .from(budgetMonths)
    .where(eq(budgetMonths.budgetMonth, budgetMonth));

  if (saved) {
    return {
      budgetMonth: saved.budgetMonth,
      expectedIncomeCents: saved.expectedIncomeCents,
      fixedTargetCents: saved.fixedTargetCents,
      savingsTargetCents: saved.savingsTargetCents,
    };
  }

  // Fallback to the most recently configured month
  const [latest] = await db
    .select()
    .from(budgetMonths)
    .orderBy(desc(budgetMonths.budgetMonth))
    .limit(1);

  if (latest) {
    return {
      budgetMonth,
      expectedIncomeCents: latest.expectedIncomeCents,
      fixedTargetCents: latest.fixedTargetCents,
      savingsTargetCents: latest.savingsTargetCents,
    };
  }

  // Otherwise derive sensible initial defaults from the last 3 COMPLETED prior months
  // (never just the first few days of the current partial month!)
  const priorMonths = [
    shiftBudgetMonth(budgetMonth, -1),
    shiftBudgetMonth(budgetMonth, -2),
    shiftBudgetMonth(budgetMonth, -3),
  ];

  const priorRows = await db
    .select()
    .from(transactions)
    .where(inArray(transactions.budgetMonth, priorMonths));

  const catById = new Map(allCategories.map((c) => [c.id, c]));

  const sumsByMonth = new Map<
    string,
    { income: number; fixed: number; savings: number }
  >();

  for (const tx of priorRows) {
    if (tx.isTransfer) continue;
    const cat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
    const bucket = resolveTransactionBucket(cat?.bucket, tx.amountCents);
    const entry = sumsByMonth.get(tx.budgetMonth) ?? {
      income: 0,
      fixed: 0,
      savings: 0,
    };
    if (bucket === 'income' && tx.amountCents > 0) entry.income += tx.amountCents;
    if (bucket === 'fixed' && tx.amountCents < 0) entry.fixed += -tx.amountCents;
    if (bucket === 'savings' && tx.amountCents < 0) entry.savings += -tx.amountCents;
    sumsByMonth.set(tx.budgetMonth, entry);
  }

  const medianCents = (vals: number[]): number => {
    const positive = vals.filter((v) => v > 0).sort((a, b) => a - b);
    if (positive.length === 0) return 0;
    const mid = Math.floor(positive.length / 2);
    const raw =
      positive.length % 2 === 1
        ? positive[mid]!
        : Math.round((positive[mid - 1]! + positive[mid]!) / 2);
    // Round inferred estimates cleanly to nearest whole dollar
    return Math.round(raw / 100) * 100;
  };

  const monthList = Array.from(sumsByMonth.values());
  let inferredIncome = medianCents(monthList.map((m) => m.income));
  let inferredFixed = medianCents(monthList.map((m) => m.fixed));
  let inferredSavings = medianCents(monthList.map((m) => m.savings));

  // If no prior months exist yet (brand new account), fall back to current month actuals
  if (monthList.length === 0) {
    for (const tx of monthTransactions) {
      if (tx.isTransfer) continue;
      const cat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
      const bucket = resolveTransactionBucket(cat?.bucket, tx.amountCents);
      if (bucket === 'income' && tx.amountCents > 0) inferredIncome += tx.amountCents;
      if (bucket === 'fixed' && tx.amountCents < 0) inferredFixed += -tx.amountCents;
      if (bucket === 'savings' && tx.amountCents < 0) inferredSavings += -tx.amountCents;
    }
  }

  // Respect explicit monthly category targets set in Buckets & Watchlists (e.g. House Fund / Emergency Savings)
  const sumCatTargets = (bucket: FlexBucket) =>
    allCategories
      .filter((c) => c.bucket === bucket && c.monthlyTargetCents && c.monthlyTargetCents > 0)
      .reduce((sum, c) => sum + (c.monthlyTargetCents ?? 0), 0);

  inferredFixed = Math.max(inferredFixed, sumCatTargets('fixed'));
  inferredSavings = Math.max(inferredSavings, sumCatTargets('savings'));

  return {
    budgetMonth,
    expectedIncomeCents: inferredIncome,
    fixedTargetCents: inferredFixed,
    savingsTargetCents: inferredSavings,
  };
}

export async function getFlexMonthSummary(
  budgetMonth: string,
  todayIso?: string
): Promise<FlexMonthSummary> {
  const [allCategories, monthTxs] = await Promise.all([
    getAllCategories(),
    getHydratedTransactions(budgetMonth),
  ]);

  const config = await resolveBudgetMonthConfig(budgetMonth, allCategories, monthTxs);

  return calculateFlexSummary({
    budgetMonth,
    config,
    categories: allCategories,
    transactions: monthTxs,
    todayIso,
  });
}

export async function getMultiMonthTrends(
  anchorMonth: string,
  monthCount = 3
): Promise<{ months: string[]; trends: CategoryMonthlyTrend[] }> {
  const months: string[] = [];
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    months.push(shiftBudgetMonth(anchorMonth, -i));
  }

  const [txRows, catRows] = await Promise.all([
    db.select().from(transactions).where(inArray(transactions.budgetMonth, months)),
    db.select().from(categories),
  ]);

  const catById = new Map(catRows.map((c) => [c.id, c]));
  const map = new Map<
    string,
    { categoryId: string | null; categoryName: string; bucket: FlexBucket; months: Record<string, number> }
  >();

  for (const tx of txRows) {
    if (tx.isTransfer) continue;
    const cat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
    const bucket = resolveTransactionBucket(cat?.bucket as FlexBucket | undefined, tx.amountCents);
    if (bucket === 'income' || bucket === 'transfer') continue;

    const key = cat?.id ?? '__uncategorized__';
    let entry = map.get(key);
    if (!entry) {
      const initialMonths: Record<string, number> = {};
      for (const m of months) initialMonths[m] = 0;
      entry = {
        categoryId: cat?.id ?? null,
        categoryName: cat?.name ?? 'Uncategorized',
        bucket,
        months: initialMonths,
      };
      map.set(key, entry);
    }

    entry.months[tx.budgetMonth] = (entry.months[tx.budgetMonth] ?? 0) + -tx.amountCents;
  }

  const latestMonth = months[months.length - 1]!;
  const priorMonths = months.slice(0, -1);

  const trends: CategoryMonthlyTrend[] = Array.from(map.values())
    .map((entry) => {
      const total = months.reduce((sum, m) => sum + (entry.months[m] ?? 0), 0);
      const averageCents = Math.round(total / months.length);
      const priorAvg =
        priorMonths.length > 0
          ? priorMonths.reduce((sum, m) => sum + (entry.months[m] ?? 0), 0) / priorMonths.length
          : 0;
      const latestSpend = entry.months[latestMonth] ?? 0;
      const latestDeltaPercent =
        priorAvg > 0 ? Math.round(((latestSpend - priorAvg) / priorAvg) * 100) : null;

      return {
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        bucket: entry.bucket,
        months: entry.months,
        averageCents,
        latestDeltaPercent,
      };
    })
    .filter((t) => t.averageCents > 0 || (t.months[latestMonth] ?? 0) > 0)
    .sort((a, b) => (b.months[latestMonth] ?? 0) - (a.months[latestMonth] ?? 0));

  return { months, trends };
}
