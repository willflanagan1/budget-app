import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  formatCents,
  parseDollarsToCents,
  type BudgetMonthConfig,
  type FlexMonthSummary,
} from '@budget/shared';

interface Props {
  summary: FlexMonthSummary;
  isSavingPlan: boolean;
  onSavePlan: (config: Omit<BudgetMonthConfig, 'budgetMonth'>) => void;
  onOpenBuckets: () => void;
}

const PACE_BADGE: Record<
  FlexMonthSummary['flexPaceStatus'],
  { label: string; cls: string }
> = {
  under_pace: {
    label: 'Under pace',
    cls: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/25',
  },
  on_pace: {
    label: 'On pace',
    cls: 'bg-white/10 text-slate-200 border-white/15',
  },
  over_pace: {
    label: 'Ahead of pace',
    cls: 'bg-amber-400/15 text-amber-300 border-amber-400/25',
  },
  over_budget: {
    label: 'Over Flex',
    cls: 'bg-rose-400/15 text-rose-300 border-rose-400/25',
  },
};

function formatCompactWhole(cents: number): string {
  return formatCents(Math.round(cents / 100) * 100, { hideDecimalsIfWhole: true });
}

export function FlexHeroCard({ summary, isSavingPlan, onSavePlan, onOpenBuckets }: Props) {
  const [editingPlan, setEditingPlan] = useState(false);
  const [incomeInput, setIncomeInput] = useState('');
  const [fixedInput, setFixedInput] = useState('');
  const [savingsInput, setSavingsInput] = useState('');

  const openPlanEditor = () => {
    setIncomeInput(String(Math.round(summary.config.expectedIncomeCents / 100)));
    setFixedInput(String(Math.round(summary.config.fixedTargetCents / 100)));
    setSavingsInput(String(Math.round(summary.config.savingsTargetCents / 100)));
    setEditingPlan(true);
  };

  const handleSave = () => {
    onSavePlan({
      expectedIncomeCents: parseDollarsToCents(incomeInput || '0'),
      fixedTargetCents: parseDollarsToCents(fixedInput || '0'),
      savingsTargetCents: parseDollarsToCents(savingsInput || '0'),
    });
    setEditingPlan(false);
  };

  const flexPercent =
    summary.flexBudgetCents > 0
      ? Math.min(Math.round((summary.flexSpentCents / summary.flexBudgetCents) * 100), 100)
      : 0;
  const paceMarkerPercent = Math.round(summary.monthProgressRatio * 100);
  const paceBadge = PACE_BADGE[summary.flexPaceStatus];

  return (
    <section className="rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)] p-4 text-[var(--text-hero-primary)] shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <span className="truncate text-[11px] font-medium uppercase tracking-wider text-[var(--text-hero-secondary)]">
              Flex Remaining
              <span className="hidden sm:inline"> · Clean Monthly Reset</span>
            </span>
            <span
              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${paceBadge.cls}`}
            >
              {paceBadge.label}
            </span>
          </div>

          <div className="mt-1.5 flex items-baseline gap-2 sm:mt-2 sm:gap-2.5">
            <span
              className={`num text-3xl font-semibold tracking-tight sm:text-4xl ${
                summary.flexRemainingCents < 0 ? 'text-rose-400' : 'text-[var(--text-hero-primary)]'
              }`}
            >
              {formatCents(summary.flexRemainingCents, { hideDecimalsIfWhole: true })}
            </span>
            <span className="num text-xs text-[var(--text-hero-secondary)] sm:text-sm">
              left of {formatCents(summary.flexBudgetCents, { hideDecimalsIfWhole: true })}
            </span>
          </div>

          <p className="num mt-1 text-xs text-[var(--text-hero-secondary)] sm:mt-1.5">
            {formatCents(summary.flexSpentCents)} spent ·{' '}
            {summary.daysRemaining > 0
              ? `${formatCents(summary.dailyFlexAllowanceCents, { hideDecimalsIfWhole: true })}/day · ${summary.daysRemaining}d left`
              : 'Month closed'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenBuckets}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-hero-primary)] hover:bg-white/10 sm:px-3"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-hero-secondary)]" />
            Buckets &amp; Watchlists
          </button>
          <button
            type="button"
            onClick={openPlanEditor}
            className="rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-hero-primary)] hover:bg-white/10 sm:px-3"
          >
            Edit plan
          </button>
        </div>
      </div>

      {/* Pace Bar with Day-of-Month Marker */}
      <div className="mt-3.5 sm:mt-5">
        <div className="relative h-2 w-full rounded-full bg-white/10 sm:h-2.5">
          <div
            className={`h-full rounded-full transition-all ${
              summary.flexRemainingCents < 0
                ? 'bg-rose-400'
                : summary.flexPaceStatus === 'over_pace'
                  ? 'bg-amber-400'
                  : 'bg-[var(--accent-bar)]'
            }`}
            style={{ width: `${flexPercent}%` }}
          />
          {paceMarkerPercent > 0 && paceMarkerPercent < 100 && (
            <div
              className="absolute -top-1 h-4 w-0.5 bg-white/75 sm:h-4.5"
              style={{ left: `${paceMarkerPercent}%` }}
              title={`Day ${summary.dayOfMonth} of ${summary.daysInMonth}`}
            />
          )}
        </div>
        <div className="num mt-1.5 flex justify-between text-[11px] text-[var(--text-hero-muted)]">
          <span>
            Day {summary.dayOfMonth} of {summary.daysInMonth}
          </span>
          <span>
            Expected by today:{' '}
            {formatCents(summary.flexExpectedSpentByTodayCents, { hideDecimalsIfWhole: true })}
          </span>
        </div>
      </div>

      {/* Compact 3-Column Breakdown Strip (Side-by-Side on Mobile & Desktop) */}
      <div className="num mt-3.5 grid grid-cols-3 gap-2.5 border-t border-[var(--border-hero)] pt-3 text-xs sm:mt-5 sm:gap-4 sm:pt-4">
        <div className="min-w-0">
          <span className="block truncate text-[11px] text-[var(--text-hero-secondary)] sm:text-xs">
            <span className="sm:hidden">Income</span>
            <span className="hidden sm:inline">Expected Income</span>
          </span>
          <p className="mt-0.5 text-sm font-semibold text-[var(--text-hero-primary)]">
            {formatCents(summary.config.expectedIncomeCents, { hideDecimalsIfWhole: true })}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-hero-muted)]">
            <span className="sm:hidden">{formatCompactWhole(summary.actualIncomeCents)} in</span>
            <span className="hidden sm:inline">
              {formatCents(summary.actualIncomeCents, { hideDecimalsIfWhole: true })} received so
              far
            </span>
          </p>
        </div>

        <div className="min-w-0">
          <span className="block truncate text-[11px] text-[var(--text-hero-secondary)] sm:text-xs">
            <span className="sm:hidden">Fixed</span>
            <span className="hidden sm:inline">Fixed Bills</span>
          </span>
          <p className="mt-0.5 text-sm font-semibold text-[var(--text-hero-primary)]">
            {formatCents(summary.config.fixedTargetCents, { hideDecimalsIfWhole: true })}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-hero-muted)]">
            <span className="sm:hidden">{formatCompactWhole(summary.fixedSpentCents)} paid</span>
            <span className="hidden sm:inline">
              {formatCents(summary.fixedSpentCents, { hideDecimalsIfWhole: true })} paid so far
            </span>
          </p>
        </div>

        <div className="min-w-0">
          <span className="block truncate text-[11px] text-[var(--text-hero-secondary)] sm:text-xs">
            Savings
          </span>
          <p className="mt-0.5 text-sm font-semibold text-[var(--text-hero-primary)]">
            {formatCents(summary.config.savingsTargetCents, { hideDecimalsIfWhole: true })}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-hero-muted)]">
            <span className="sm:hidden">{formatCompactWhole(summary.savingsSpentCents)} saved</span>
            <span className="hidden sm:inline">
              {summary.config.savingsTargetCents === 0 && summary.savingsSpentCents === 0
                ? 'Set in Edit plan'
                : `${formatCents(summary.savingsSpentCents, { hideDecimalsIfWhole: true })} set aside so far`}
            </span>
          </p>
        </div>
      </div>

      {/* Inline Monthly Plan Editor */}
      {editingPlan && (
        <div className="mt-3.5 rounded-lg border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] p-3.5 sm:mt-4 sm:p-4">
          <p className="text-xs font-medium text-[var(--text-hero-primary)]">
            Monthly Plan ({summary.monthLabel})
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs text-[var(--text-hero-secondary)]">
              Expected Income ($)
              <input
                type="number"
                min={0}
                value={incomeInput}
                onChange={(e) => setIncomeInput(e.target.value)}
                className="num mt-1 w-full rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero)] px-2.5 py-1.5 text-base text-[var(--text-hero-primary)] focus:border-[var(--accent-bar)] focus:outline-none sm:text-sm"
              />
            </label>
            <label className="block text-xs text-[var(--text-hero-secondary)]">
              Fixed Bills ($)
              <input
                type="number"
                min={0}
                value={fixedInput}
                onChange={(e) => setFixedInput(e.target.value)}
                className="num mt-1 w-full rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero)] px-2.5 py-1.5 text-base text-[var(--text-hero-primary)] focus:border-[var(--accent-bar)] focus:outline-none sm:text-sm"
              />
            </label>
            <label className="block text-xs text-[var(--text-hero-secondary)]">
              Savings ($)
              <input
                type="number"
                min={0}
                value={savingsInput}
                onChange={(e) => setSavingsInput(e.target.value)}
                className="num mt-1 w-full rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero)] px-2.5 py-1.5 text-base text-[var(--text-hero-primary)] focus:border-[var(--accent-bar)] focus:outline-none sm:text-sm"
              />
            </label>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingPlan(false)}
              className="rounded-md border border-[var(--border-hero)] px-3 py-1.5 text-xs font-medium text-[var(--text-hero-secondary)] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSavingPlan}
              onClick={handleSave}
              className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Save plan
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
