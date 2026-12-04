import { formatCents, formatShortDate, type RecurringCharge } from '@budget/shared';
import type { InsightsDrillDownFilter } from './AskMoneyBar';

interface Props {
  recurring: RecurringCharge[];
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}

export function RecurringTab({ recurring, onDrillDown }: Props) {
  return (
    <section className="surface-panel overflow-hidden rounded-xl">
      {recurring.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
          No recurring charges detected across multiple months yet.
        </p>
      ) : (
        <>
          {/* Mobile (<768px): Zero-Swipe 2-Line Rows */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {recurring.map((r) => (
              <button
                key={r.merchant}
                type="button"
                onClick={() => onDrillDown({ search: r.merchant, allMonths: true })}
                className="block w-full px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {r.merchant}
                    </span>
                    {r.priceChangePercent !== null && r.priceChangePercent > 0 && (
                      <span className="num shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        +{r.priceChangePercent}% hike
                      </span>
                    )}
                  </div>
                  <span className="num shrink-0 text-sm font-semibold text-[var(--text-primary)]">
                    {formatCents(r.estimatedMonthlyCents)}
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">/mo</span>
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span className="truncate">{r.categoryName ?? 'Uncategorized'}</span>
                  <span className="num shrink-0">Last: {formatShortDate(r.lastChargedDate)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Desktop (>=768px): 4-Column Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="px-5 py-2.5">Merchant</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="num px-3 py-2.5 text-right">Last Charged</th>
                  <th className="num px-5 py-2.5 text-right">Monthly Est.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {recurring.map((r) => (
                  <tr
                    key={r.merchant}
                    onClick={() => onDrillDown({ search: r.merchant, allMonths: true })}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <td className="px-5 py-2.5 font-medium text-[var(--text-primary)]">
                      <span>{r.merchant}</span>
                      {r.priceChangePercent !== null && r.priceChangePercent > 0 && (
                        <span className="num ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          +{r.priceChangePercent}% hike
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[var(--text-muted)]">
                      {r.categoryName ?? 'Uncategorized'}
                    </td>
                    <td className="num px-3 py-2.5 text-right text-xs text-[var(--text-secondary)]">
                      {r.lastChargedDate}
                    </td>
                    <td className="num px-5 py-2.5 text-right font-medium text-[var(--text-primary)]">
                      {formatCents(r.estimatedMonthlyCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
