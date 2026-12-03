import { Repeat } from 'lucide-react';
import { formatCents, type RecurringCharge } from '@budget/shared';
import { Panel } from '@/components/ui/Panel';
import type { InsightsDrillDownFilter } from './AskMoneyBar';

interface Props {
  recurring: RecurringCharge[];
  totalMonthlyCents: number;
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}

export function RecurringTab({ recurring, totalMonthlyCents, onDrillDown }: Props) {
  return (
    <Panel
      title={
        <>
          <Repeat className="h-3.5 w-3.5" />
          Detected Recurring &amp; Subscriptions
        </>
      }
      action={
        <span className="num text-xs text-[var(--text-secondary)]">
          Est.{' '}
          <strong className="font-semibold text-[var(--text-primary)]">
            {formatCents(totalMonthlyCents, { hideDecimalsIfWhole: true })}/mo
          </strong>
        </span>
      }
    >
      {recurring.length === 0 ? (
        <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
          No recurring charges detected across multiple months yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="px-5 py-2">Merchant</th>
                <th className="px-3 py-2">Category</th>
                <th className="num px-3 py-2 text-right">Last Charged</th>
                <th className="num px-5 py-2 text-right">Monthly Est.</th>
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
      )}
    </Panel>
  );
}
