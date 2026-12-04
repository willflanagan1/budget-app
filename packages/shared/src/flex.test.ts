import { describe, expect, it } from 'vitest';
import {
  calculateFlexSummary,
  formatCents,
  formatMonthAbbr,
  formatShortDate,
  getMonthBoundarySuggestion,
  isoDayDiff,
  isoDayDiffAbs,
  parseDollarsToCents,
  resolveTransactionBucket,
  type Category,
  type Transaction,
} from './index.js';

describe('money & date helpers', () => {
  it('parses dollars to cents without floating-point errors', () => {
    expect(parseDollarsToCents('$1,234.56')).toBe(123456);
    expect(parseDollarsToCents(19.99)).toBe(1999);
    expect(formatCents(-4782)).toBe('-$47.82');
    expect(formatCents(150000, { hideDecimalsIfWhole: true })).toBe('$1,500');
  });

  it('computes signed and absolute ISO day differences cleanly', () => {
    expect(isoDayDiff('2026-11-30', '2026-12-03')).toBe(3);
    expect(isoDayDiff('2026-12-03', '2026-11-30')).toBe(-3);
    expect(isoDayDiffAbs('2026-12-03', '2026-11-30')).toBe(3);
    expect(formatShortDate('2026-12-03')).toBe('Dec 3');
    expect(formatMonthAbbr('2026-10')).toBe('Oct');
  });

  it('resolves default transaction buckets consistently', () => {
    expect(resolveTransactionBucket('fixed', -1000)).toBe('fixed');
    expect(resolveTransactionBucket(null, 50000)).toBe('income');
    expect(resolveTransactionBucket(undefined, -2500)).toBe('flex');
  });
});

describe('month boundary helpers', () => {
  it('suggests previous month for early-posting transactions (days 1-3)', () => {
    const suggestion = getMonthBoundarySuggestion('2026-12-02', '2026-12');
    expect(suggestion?.direction).toBe('prev');
    expect(suggestion?.targetBudgetMonth).toBe('2026-11');
  });

  it('suggests next month for end-of-month transactions (days 29-31)', () => {
    const suggestion = getMonthBoundarySuggestion('2026-11-30', '2026-11');
    expect(suggestion?.direction).toBe('next');
    expect(suggestion?.targetBudgetMonth).toBe('2026-12');
  });

  it('returns null when already shifted or mid-month', () => {
    expect(getMonthBoundarySuggestion('2026-12-02', '2026-11')).toBeNull();
    expect(getMonthBoundarySuggestion('2026-12-15', '2026-12')).toBeNull();
  });
});

describe('Flex Budgeting engine', () => {
  const categories: Category[] = [
    { id: 'c-inc', name: 'Paycheck', groupName: 'Income', bucket: 'income', isWatchlist: false, monthlyTargetCents: null, externalId: null },
    { id: 'c-rent', name: 'Rent', groupName: 'Bills', bucket: 'fixed', isWatchlist: false, monthlyTargetCents: 200000, externalId: null },
    { id: 'c-save', name: 'Investments', groupName: 'Savings', bucket: 'savings', isWatchlist: false, monthlyTargetCents: 100000, externalId: null },
    { id: 'c-din', name: 'Dining Out', groupName: 'Everyday', bucket: 'flex', isWatchlist: true, monthlyTargetCents: 40000, externalId: null },
    { id: 'c-groc', name: 'Groceries', groupName: 'Everyday', bucket: 'flex', isWatchlist: false, monthlyTargetCents: null, externalId: null },
  ];

  const baseTx = (overrides: Partial<Transaction>): Transaction => ({
    id: 't1',
    accountId: 'a1',
    externalId: null,
    postedDate: '2026-12-10',
    transactionDate: '2026-12-10',
    budgetMonth: '2026-12',
    amountCents: -5000,
    rawPayee: 'Trader Joes',
    cleanPayee: 'Trader Joes',
    memo: null,
    categoryId: 'c-groc',
    categorySource: 'user',
    aiConfidence: null,
    isPending: false,
    isTransfer: false,
    matchedReceiptId: null,
    ...overrides,
  });

  it('calculates clean monthly Flex remaining and respects budgetMonth shifts', () => {
    const transactions: Transaction[] = [
      baseTx({ id: 't-inc', amountCents: 500000, categoryId: 'c-inc', cleanPayee: 'Employer' }),
      baseTx({ id: 't-rent', amountCents: -200000, categoryId: 'c-rent', cleanPayee: 'Landlord' }),
      baseTx({ id: 't-din', amountCents: -25000, categoryId: 'c-din', cleanPayee: 'Sweetgreen' }),
      // Posted Dec 2, shifted back to Nov — must NOT count in December Flex!
      baseTx({
        id: 't-shifted',
        postedDate: '2026-12-02',
        transactionDate: '2026-12-02',
        budgetMonth: '2026-11',
        amountCents: -15000,
        categoryId: 'c-groc',
      }),
    ];

    const summary = calculateFlexSummary({
      budgetMonth: '2026-12',
      config: {
        budgetMonth: '2026-12',
        expectedIncomeCents: 500000,
        fixedTargetCents: 200000,
        savingsTargetCents: 100000,
      },
      categories,
      transactions,
      now: new Date(2026, 11, 15),
    });

    // Flex budget = 5000 - 2000 - 1000 = $2,000 (200000 cents)
    expect(summary.flexBudgetCents).toBe(200000);
    // Only $250 dining counts in December Flex (shifted Nov purchase excluded)
    expect(summary.flexSpentCents).toBe(25000);
    expect(summary.flexRemainingCents).toBe(175000);
    expect(summary.watchlists).toHaveLength(1);
    expect(summary.watchlists[0]?.percentUsed).toBe(63);
  });

  it('honors explicit client todayIso to avoid UTC date rollover mismatch', () => {
    const summary = calculateFlexSummary({
      budgetMonth: '2026-12',
      config: {
        budgetMonth: '2026-12',
        expectedIncomeCents: 688400,
        fixedTargetCents: 306000,
        savingsTargetCents: 20000,
      },
      categories,
      transactions: [],
      // Even if server Date is already Dec 4 in UTC, client local date Dec 3 must win
      now: new Date(Date.UTC(2026, 11, 4, 4, 0, 0)),
      todayIso: '2026-12-03',
    });

    expect(summary.dayOfMonth).toBe(3);
    expect(summary.daysRemaining).toBe(28);
    expect(summary.flexBudgetCents).toBe(362400);
    expect(summary.flexExpectedSpentByTodayCents).toBe(Math.round(362400 * (3 / 31)));
  });
});
