import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatCents } from '@budget/shared';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { AskMoneyBar, type InsightsDrillDownFilter } from './AskMoneyBar';
import { BriefingTab } from './BriefingTab';
import { CategoryTrendsTab } from './CategoryTrendsTab';
import { RecurringTab } from './RecurringTab';

interface Props {
  budgetMonth: string;
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}

type InsightsSubTab = 'categories' | 'briefing' | 'recurring';

export function InsightsView({ budgetMonth, onDrillDown }: Props) {
  const queryClient = useQueryClient();
  const [subTab, setSubTab] = useState<InsightsSubTab>('categories');

  const { data: trendsData, isLoading: trendsLoading } = useQuery({
    queryKey: queryKeys.trends(budgetMonth),
    queryFn: () => api.getTrends(budgetMonth, 3),
  });

  const { data: overview, isLoading: overviewLoading } = useQuery({
    queryKey: queryKeys.insightsOverview(budgetMonth),
    queryFn: () => api.getInsightsOverview(budgetMonth),
  });

  const briefingMutation = useMutation({
    mutationFn: () => api.generateBriefing(budgetMonth),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.insightsOverview(budgetMonth) });
    },
  });

  if (trendsLoading || overviewLoading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)]" />
        <div className="surface-panel h-64 animate-pulse rounded-xl" />
      </div>
    );
  }

  const months = trendsData?.months ?? [];
  const trends = trendsData?.trends ?? [];
  const recurring = overview?.recurringCharges ?? [];

  const rollingDeltaCents =
    (overview?.rolling30FlexCents ?? 0) - (overview?.prior30FlexCents ?? 0);
  const rollingDeltaPct =
    overview && overview.prior30FlexCents > 0
      ? Math.round((rollingDeltaCents / overview.prior30FlexCents) * 100)
      : null;

  return (
    <div className="space-y-5">
      <AskMoneyBar onDrillDown={onDrillDown} />

      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="grid w-full grid-cols-3 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-0.5 text-xs md:inline-flex md:w-auto">
          {(
            [
              { id: 'categories', label: 'By Category' },
              { id: 'briefing', label: 'AI Briefing' },
              {
                id: 'recurring',
                label: `Recurring${recurring.length > 0 ? ` (${recurring.length})` : ''}`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-md px-2.5 py-1.5 text-center font-medium transition-colors md:px-3 ${
                subTab === tab.id
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {overview && (
          <span className="num text-xs text-[var(--text-muted)]">
            {subTab === 'recurring' ? (
              <>
                Est. recurring:{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {formatCents(overview.totalMonthlyRecurringCents, { hideDecimalsIfWhole: true })}
                  /mo
                </strong>
              </>
            ) : (
              <>
                Last 30d Flex:{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {formatCents(overview.rolling30FlexCents, { hideDecimalsIfWhole: true })}
                </strong>
                {rollingDeltaPct !== null && (
                  <span
                    className={`ml-1.5 font-medium ${
                      rollingDeltaPct > 10
                        ? 'text-rose-600 dark:text-rose-400'
                        : rollingDeltaPct < -5
                          ? 'text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    ({rollingDeltaPct > 0 ? `+${rollingDeltaPct}%` : `${rollingDeltaPct}%`} vs
                    prior 30d)
                  </span>
                )}
              </>
            )}
          </span>
        )}
      </div>

      {subTab === 'categories' && (
        <CategoryTrendsTab months={months} trends={trends} onDrillDown={onDrillDown} />
      )}

      {subTab === 'briefing' && (
        <BriefingTab
          briefing={overview?.briefing ?? null}
          isGenerating={briefingMutation.isPending}
          errorMessage={briefingMutation.isError ? briefingMutation.error.message : null}
          onGenerate={() => briefingMutation.mutate()}
          onDrillDown={onDrillDown}
        />
      )}

      {subTab === 'recurring' && (
        <RecurringTab recurring={recurring} onDrillDown={onDrillDown} />
      )}
    </div>
  );
}
