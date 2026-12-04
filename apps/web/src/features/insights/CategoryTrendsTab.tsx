import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BUCKET_LABELS,
  formatCents,
  formatMonthAbbr,
  formatShortMonthLabel,
  type CategoryMonthlyTrend,
} from '@budget/shared';
import { BucketDot } from '@/components/BucketDot';
import type { InsightsDrillDownFilter } from './AskMoneyBar';

interface Props {
  months: string[];
  trends: CategoryMonthlyTrend[];
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}

function DeltaLabel({ delta }: { delta: number | null }) {
  if (delta === null) {
    return <span className="text-[var(--text-muted)]">—</span>;
  }
  return (
    <span
      className={
        delta > 15
          ? 'font-medium text-rose-600 dark:text-rose-400'
          : delta < -10
            ? 'font-medium text-[var(--accent-text)]'
            : 'text-[var(--text-muted)]'
      }
    >
      {delta > 0 ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

export function CategoryTrendsTab({ months, trends, onDrillDown }: Props) {
  const latestMonth = months[months.length - 1];
  const monthlyTotals = months.map((m) => {
    const flexCents = trends
      .filter((t) => t.bucket === 'flex')
      .reduce((sum, t) => sum + (t.months[m] ?? 0), 0);
    return {
      month: formatShortMonthLabel(m),
      flexDollars: Math.round(flexCents / 100),
    };
  });

  return (
    <div className="space-y-6">
      <section className="surface-panel overflow-hidden rounded-xl">
        {/* Mobile (<768px): Stacked 2-Band Rows with 4-Column Tabular Strip */}
        <div className="divide-y divide-[var(--border-subtle)] md:hidden">
          {trends.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              No category spending recorded yet.
            </p>
          ) : (
            trends.map((row) => {
              const latestVal = latestMonth ? (row.months[latestMonth] ?? 0) : 0;
              return (
                <button
                  key={row.categoryId ?? 'uncat'}
                  type="button"
                  disabled={!row.categoryId}
                  onClick={() =>
                    row.categoryId &&
                    onDrillDown({ categoryId: row.categoryId, allMonths: true })
                  }
                  className="block w-full px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-default"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <BucketDot bucket={row.bucket} />
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {row.categoryName}
                      </span>
                    </span>
                    <span className="num flex shrink-0 items-baseline gap-1.5 text-xs">
                      <strong className="text-sm font-semibold text-[var(--text-primary)]">
                        {formatCents(latestVal, { hideDecimalsIfWhole: true })}
                      </strong>
                      <DeltaLabel delta={row.latestDeltaPercent} />
                    </span>
                  </div>

                  <div className="num mt-2 grid grid-cols-4 gap-2 text-xs">
                    {months.map((m) => (
                      <div key={m}>
                        <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                          {formatMonthAbbr(m)}
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {formatCents(row.months[m] ?? 0, { hideDecimalsIfWhole: true })}
                        </span>
                      </div>
                    ))}
                    <div className="text-right">
                      <span className="block text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        Avg
                      </span>
                      <span className="font-medium text-[var(--text-primary)]">
                        {formatCents(row.averageCents, { hideDecimalsIfWhole: true })}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Desktop (>=768px): Full Multi-Month Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="px-5 py-2.5">Category</th>
                <th className="px-3 py-2.5">Bucket</th>
                {months.map((m) => (
                  <th key={m} className="num px-3 py-2.5 text-right">
                    {formatShortMonthLabel(m)}
                  </th>
                ))}
                <th className="num px-3 py-2.5 text-right">3-Mo Avg</th>
                <th className="num px-5 py-2.5 text-right">vs Prior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {trends.map((row) => (
                <tr
                  key={row.categoryId ?? 'uncat'}
                  onClick={() =>
                    row.categoryId && onDrillDown({ categoryId: row.categoryId, allMonths: true })
                  }
                  className={
                    row.categoryId
                      ? 'cursor-pointer transition-colors hover:bg-[var(--bg-hover)]'
                      : ''
                  }
                >
                  <td className="px-5 py-2.5 font-medium text-[var(--text-primary)]">
                    <span className="inline-flex items-center gap-2">
                      <BucketDot bucket={row.bucket} />
                      {row.categoryName}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
                    {BUCKET_LABELS[row.bucket] ?? row.bucket}
                  </td>
                  {months.map((m) => (
                    <td
                      key={m}
                      className="num px-3 py-2.5 text-right text-[var(--text-secondary)]"
                    >
                      {formatCents(row.months[m] ?? 0, { hideDecimalsIfWhole: true })}
                    </td>
                  ))}
                  <td className="num px-3 py-2.5 text-right font-medium text-[var(--text-primary)]">
                    {formatCents(row.averageCents, { hideDecimalsIfWhole: true })}
                  </td>
                  <td className="num px-5 py-2.5 text-right text-xs">
                    <DeltaLabel delta={row.latestDeltaPercent} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="surface-panel rounded-xl p-5">
        <div className="mb-4 flex items-baseline justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            3-Month Flex Spending
          </h3>
          <span className="text-xs text-[var(--text-muted)]">Excludes Fixed bills &amp; Savings</span>
        </div>

        {trends.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            Connect SimpleFIN or import statements to inspect multi-month trends.
          </p>
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTotals} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 12 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-hover)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value: number) => [`$${value.toLocaleString()}`, 'Flex Spend']}
                />
                <Bar
                  dataKey="flexDollars"
                  fill="var(--chart-bar)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
