import { AlertCircle, ArrowLeftRight, Package, Sparkles } from 'lucide-react';
import { formatCents, formatShortMonthLabel, type NeedsAttentionItem } from '@budget/shared';
import { Panel } from '@/components/ui/Panel';

interface Props {
  items: NeedsAttentionItem[];
  isShifting: boolean;
  onShiftMonth: (txId: string, targetMonth: string) => void;
}

export function NeedsAttentionCard({ items, isShifting, onShiftMonth }: Props) {
  if (items.length === 0) return null;

  return (
    <Panel
      title="Needs Attention"
      action={
        <span className="num rounded bg-[var(--border-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
          {items.length}
        </span>
      }
    >
      <div className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => (
          <div key={item.id} className="px-5 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                  {item.kind === 'boundary_date' && (
                    <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  {item.kind === 'uncategorized' && (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  {item.kind === 'low_confidence_ai' && (
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  )}
                  {item.kind === 'unmatched_amazon' && (
                    <Package className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className="truncate">{item.title}</span>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.subtitle}</p>
              </div>
              <span className="num shrink-0 text-sm font-medium text-[var(--text-primary)]">
                {formatCents(item.amountCents)}
              </span>
            </div>

            {item.kind === 'boundary_date' && item.suggestedBudgetMonth && (
              <div className="mt-2">
                <button
                  type="button"
                  disabled={isShifting}
                  onClick={() => onShiftMonth(item.transactionId, item.suggestedBudgetMonth!)}
                  className="rounded border border-[var(--border)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                >
                  Count in {formatShortMonthLabel(item.suggestedBudgetMonth)}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
