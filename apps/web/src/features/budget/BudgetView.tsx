import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Link2 } from 'lucide-react';
import {
  formatCents,
  type BudgetMonthConfig,
  type Category,
  type FlexBucket,
} from '@budget/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';
import { BucketDot } from '@/components/BucketDot';
import { CategoryBucketModal } from '@/components/CategoryBucketModal';
import { Panel } from '@/components/ui/Panel';
import { FlexHeroCard } from './FlexHeroCard';
import { NeedsAttentionCard } from './NeedsAttentionCard';

interface Props {
  budgetMonth: string;
  categories: Category[];
  onNavigateConnections: () => void;
  onFilterTransactions: (filter: {
    bucket?: FlexBucket | 'uncategorized';
    categoryId?: string;
  }) => void;
}

export function BudgetView({
  budgetMonth,
  categories,
  onNavigateConnections,
  onFilterTransactions,
}: Props) {
  const queryClient = useQueryClient();
  const [bucketsOpen, setBucketsOpen] = useState(false);

  const { data: summary, isLoading } = useQuery({
    queryKey: queryKeys.budget(budgetMonth),
    queryFn: () => api.getBudgetMonth(budgetMonth),
  });

  const savePlan = useMutation({
    mutationFn: (config: Omit<BudgetMonthConfig, 'budgetMonth'>) =>
      api.updateBudgetMonth(budgetMonth, config),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.budget(budgetMonth) });
    },
  });

  const shiftBoundaryTx = useMutation({
    mutationFn: ({ txId, targetMonth }: { txId: string; targetMonth: string }) =>
      api.updateTransaction(txId, { budgetMonth: targetMonth }),
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
    },
  });

  if (isLoading || !summary) {
    return (
      <div className="space-y-4">
        <div className="h-44 animate-pulse rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)]" />
        <div className="surface-panel h-32 animate-pulse rounded-xl" />
      </div>
    );
  }

  const isEmpty =
    summary.config.expectedIncomeCents === 0 &&
    summary.flexSpentCents === 0 &&
    summary.fixedSpentCents === 0 &&
    categories.length === 0;

  if (isEmpty) {
    return (
      <div className="rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)] p-8 text-[var(--text-hero-primary)]">
        <h2 className="text-base font-semibold">Get your numbers in here</h2>
        <p className="mt-1.5 max-w-lg text-sm text-[var(--text-hero-secondary)]">
          Connect your banks via SimpleFIN Bridge or import an Apple Card statement to start
          tracking your Flex budget.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onNavigateConnections}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Link2 className="h-3.5 w-3.5" />
            Connect banks
          </button>
        </div>
      </div>
    );
  }

  const paceMarkerPercent = Math.round(summary.monthProgressRatio * 100);
  const fixedAndSavings = [
    ...summary.fixedBreakdown.map((item) => ({ ...item, bucket: 'fixed' as const })),
    ...summary.savingsBreakdown.map((item) => ({ ...item, bucket: 'savings' as const })),
  ];

  return (
    <div className="space-y-6">
      <FlexHeroCard
        summary={summary}
        isSavingPlan={savePlan.isPending}
        onSavePlan={(cfg) => savePlan.mutate(cfg)}
        onOpenBuckets={() => setBucketsOpen(true)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Pinned Watchlists & Flex Spending Breakdown */}
        <div className="space-y-6 lg:col-span-7">
          {summary.watchlists.length > 0 && (
            <Panel
              title="Pinned Watchlists"
              action={
                <button
                  type="button"
                  onClick={() => setBucketsOpen(true)}
                  className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                >
                  Edit
                </button>
              }
            >
              <div className="divide-y divide-[var(--border-subtle)]">
                {summary.watchlists.map((w) => (
                  <button
                    key={w.categoryId}
                    type="button"
                    onClick={() => onFilterTransactions({ categoryId: w.categoryId })}
                    className="block w-full px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-[var(--text-primary)]">
                        {w.categoryName}
                      </span>
                      <span className="num text-xs text-[var(--text-secondary)]">
                        <strong className="font-semibold text-[var(--text-primary)]">
                          {formatCents(w.spentCents, { hideDecimalsIfWhole: true })}
                        </strong>{' '}
                        / {formatCents(w.targetCents, { hideDecimalsIfWhole: true })}
                      </span>
                    </div>
                    <div className="relative mt-2 h-1.5 w-full rounded-full bg-[var(--border-subtle)]">
                      <div
                        className={`h-full rounded-full ${
                          w.paceStatus === 'over'
                            ? 'bg-rose-600'
                            : w.paceStatus === 'ahead'
                              ? 'bg-amber-500'
                              : 'bg-[var(--accent)]'
                        }`}
                        style={{ width: `${Math.min(w.percentUsed, 100)}%` }}
                      />
                      {paceMarkerPercent > 0 && paceMarkerPercent < 100 && (
                        <div
                          className="absolute -top-0.5 h-2.5 w-px bg-[var(--text-muted)]"
                          style={{ left: `${paceMarkerPercent}%` }}
                        />
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </Panel>
          )}

          <Panel
            title="Where Flex Went"
            action={
              <button
                type="button"
                onClick={() => onFilterTransactions({ bucket: 'flex' })}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                View ledger <ChevronRight className="h-3.5 w-3.5" />
              </button>
            }
          >
            {summary.flexBreakdown.length === 0 ? (
              <p className="px-5 py-6 text-xs text-[var(--text-muted)]">
                No Flex spending recorded this month.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {summary.flexBreakdown.map((item) => (
                  <button
                    key={item.categoryId ?? 'uncat'}
                    type="button"
                    onClick={() =>
                      item.categoryId
                        ? onFilterTransactions({ categoryId: item.categoryId })
                        : onFilterTransactions({ bucket: 'uncategorized' })
                    }
                    className="flex w-full items-center justify-between px-5 py-2.5 text-left text-sm transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <span className="flex items-center gap-2 text-[var(--text-primary)]">
                      <BucketDot bucket={item.categoryId ? 'flex' : null} />
                      {item.categoryName}
                      <span className="num text-xs text-[var(--text-muted)]">
                        {item.transactionCount}
                      </span>
                    </span>
                    <span className="num font-medium text-[var(--text-primary)]">
                      {formatCents(item.spentCents)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Right: Needs Attention Queue & Fixed/Savings Status */}
        <div className="space-y-6 lg:col-span-5">
          <NeedsAttentionCard
            items={summary.needsAttention}
            isShifting={shiftBoundaryTx.isPending}
            onShiftMonth={(txId, targetMonth) => shiftBoundaryTx.mutate({ txId, targetMonth })}
          />

          <Panel title="Fixed & Savings">
            <div className="divide-y divide-[var(--border-subtle)]">
              {fixedAndSavings.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[var(--text-muted)]">
                  No Fixed or Savings items recorded yet this month.
                </p>
              ) : (
                fixedAndSavings.map((item) => (
                  <button
                    key={item.categoryId ?? item.categoryName}
                    type="button"
                    onClick={() =>
                      item.categoryId && onFilterTransactions({ categoryId: item.categoryId })
                    }
                    className="flex w-full items-center justify-between px-5 py-2.5 text-left text-sm transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-[var(--text-primary)]">
                      <BucketDot bucket={item.bucket} />
                      <span className="truncate">{item.categoryName}</span>
                    </span>
                    <span className="num shrink-0 text-xs text-[var(--text-secondary)]">
                      <strong className="font-medium text-[var(--text-primary)]">
                        {formatCents(item.spentCents, { hideDecimalsIfWhole: true })}
                      </strong>
                      {item.targetCents ? (
                        <span className="text-[var(--text-muted)]">
                          {' '}
                          / {formatCents(item.targetCents, { hideDecimalsIfWhole: true })}
                        </span>
                      ) : null}
                    </span>
                  </button>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>

      <CategoryBucketModal
        open={bucketsOpen}
        categories={categories}
        onClose={() => setBucketsOpen(false)}
      />
    </div>
  );
}
