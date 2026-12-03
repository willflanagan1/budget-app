import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@budget/shared';
import { computeRolling30DayComparison, detectRecurringCharges } from './insights/index.js';

const mkTx = (overrides: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2),
  accountId: 'a1',
  externalId: null,
  postedDate: '2026-11-15',
  transactionDate: '2026-11-15',
  budgetMonth: '2026-11',
  amountCents: -1500,
  rawPayee: 'Netflix',
  cleanPayee: 'Netflix',
  memo: null,
  categoryId: 'c-sub',
  categoryName: 'Subscriptions',
  categoryBucket: 'fixed',
  categorySource: 'ai',
  aiConfidence: 0.95,
  isPending: false,
  isTransfer: false,
  matchedReceiptId: null,
  ...overrides,
});

describe('Phase 3 deterministic insights analytics', () => {
  it('detects recurring subscriptions and flags price hikes while ignoring erratic Amazon retail', () => {
    const anchor = new Date('2026-12-03T12:00:00Z');
    const txs: Transaction[] = [
      // Netflix recurring with a price increase in Nov ($15.49 -> $17.99 = +16%)
      mkTx({ transactionDate: '2026-09-10', budgetMonth: '2026-09', amountCents: -1549 }),
      mkTx({ transactionDate: '2026-10-10', budgetMonth: '2026-10', amountCents: -1549 }),
      mkTx({ transactionDate: '2026-11-10', budgetMonth: '2026-11', amountCents: -1799 }),
      // Spotify flat recurring
      mkTx({ cleanPayee: 'Spotify', rawPayee: 'SPOTIFY USA', transactionDate: '2026-10-05', budgetMonth: '2026-10', amountCents: -1199 }),
      mkTx({ cleanPayee: 'Spotify', rawPayee: 'SPOTIFY USA', transactionDate: '2026-11-05', budgetMonth: '2026-11', amountCents: -1199 }),
      // Amazon retail should NOT be flagged as a subscription
      mkTx({ cleanPayee: 'Amazon', rawPayee: 'AMZN MKTP US', transactionDate: '2026-10-12', budgetMonth: '2026-10', amountCents: -3000, categoryBucket: 'flex' }),
      mkTx({ cleanPayee: 'Amazon', rawPayee: 'AMZN MKTP US', transactionDate: '2026-11-12', budgetMonth: '2026-11', amountCents: -3000, categoryBucket: 'flex' }),
    ];

    const recurring = detectRecurringCharges(txs, anchor);
    expect(recurring.map((r) => r.merchant)).toEqual(['Netflix', 'Spotify']);
    expect(recurring[0]?.priceChangePercent).toBe(16);
    expect(recurring[1]?.priceChangePercent).toBeNull();
  });

  it('computes rolling 30-day vs prior 30-day Flex deltas accurately', () => {
    const anchor = new Date('2026-12-03T12:00:00Z');
    const categories: Category[] = [
      { id: 'c-din', name: 'Dining', groupName: 'Flex', bucket: 'flex', isWatchlist: false, monthlyTargetCents: null, externalId: null },
    ];
    const txs: Transaction[] = [
      // Inside last 30 days (Nov 4 - Dec 3)
      mkTx({ transactionDate: '2026-11-20', budgetMonth: '2026-11', amountCents: -30000, categoryId: 'c-din', categoryName: 'Dining', categoryBucket: 'flex' }),
      // Inside prior 30 days (Oct 5 - Nov 3)
      mkTx({ transactionDate: '2026-10-20', budgetMonth: '2026-10', amountCents: -20000, categoryId: 'c-din', categoryName: 'Dining', categoryBucket: 'flex' }),
    ];

    const res = computeRolling30DayComparison(txs, categories, anchor);
    expect(res.rolling30FlexCents).toBe(30000);
    expect(res.prior30FlexCents).toBe(20000);
    expect(res.rollingDeltas[0]?.deltaPercent).toBe(50);
  });
});
