import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Calendar, Package, Split, X } from 'lucide-react';
import {
  formatCents,
  formatShortMonthLabel,
  getMonthBoundarySuggestion,
  isAmazonPayee,
  shiftBudgetMonth,
  toBudgetMonth,
  type Category,
  type Transaction,
} from '@budget/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';

interface Props {
  transaction: Transaction | null;
  categories: Category[];
  onClose: () => void;
}

export function TransactionDrawer({ transaction, categories, onClose }: Props) {
  const queryClient = useQueryClient();
  const [cleanPayee, setCleanPayee] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [budgetMonth, setBudgetMonth] = useState('');
  const [memo, setMemo] = useState('');
  const [rememberRule, setRememberRule] = useState(false);

  // Split mode for multi-item matched Amazon receipts
  const [splitMode, setSplitMode] = useState(false);
  const [splitRows, setSplitRows] = useState<
    Array<{ cleanPayee: string; amountCents: number; categoryId: string }>
  >([]);

  useEffect(() => {
    if (!transaction) return;
    setCleanPayee(transaction.cleanPayee);
    setCategoryId(transaction.categoryId ?? '');
    setBudgetMonth(transaction.budgetMonth);
    setMemo(transaction.memo ?? '');
    setRememberRule(false);
    setSplitMode(false);
    setSplitRows([]);
  }, [transaction]);

  const { data: receiptData } = useQuery({
    queryKey: queryKeys.receipt(transaction?.matchedReceiptId),
    queryFn: () => api.getReceipt(transaction!.matchedReceiptId!),
    enabled: Boolean(transaction?.matchedReceiptId),
  });

  const receipt = receiptData?.receipt ?? null;

  const mutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.updateTransaction>[1]) => {
      if (!transaction) throw new Error('No transaction selected');
      return api.updateTransaction(transaction.id, payload);
    },
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      onClose();
    },
  });

  const splitMutation = useMutation({
    mutationFn: () => {
      if (!transaction) throw new Error('No transaction selected');
      return api.splitTransaction(transaction.id, {
        splits: splitRows.map((r) => ({
          cleanPayee: r.cleanPayee,
          amountCents: r.amountCents,
          categoryId: r.categoryId || null,
        })),
      });
    },
    onSuccess: () => {
      void invalidateFinancialData(queryClient);
      onClose();
    },
  });

  if (!transaction) return null;

  const naturalMonth = toBudgetMonth(transaction.transactionDate);
  const isShifted = transaction.budgetMonth !== naturalMonth;
  const suggestion = getMonthBoundarySuggestion(transaction.transactionDate, budgetMonth);
  const prevMonth = shiftBudgetMonth(naturalMonth, -1);
  const nextMonth = shiftBudgetMonth(naturalMonth, 1);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate({
      cleanPayee: cleanPayee.trim() || transaction.cleanPayee,
      categoryId: categoryId || null,
      budgetMonth,
      memo: memo.trim() || null,
      rememberRule,
    });
  };

  const quickShiftMonth = (targetMonth: string) => {
    mutation.mutate({ budgetMonth: targetMonth });
  };

  const openSplitFromReceipt = () => {
    if (!receipt || receipt.items.length < 2) return;
    const sign = transaction.amountCents < 0 ? -1 : 1;
    const rawTotal = receipt.items.reduce((sum, i) => sum + i.unitPriceCents * i.quantity, 0);
    const targetAbs = Math.abs(transaction.amountCents);

    // Proportionally distribute tax/shipping so splits sum cleanly to exact bank charge
    let runningAbs = 0;
    const rows = receipt.items.map((item, idx) => {
      const itemSub = item.unitPriceCents * item.quantity;
      const isLast = idx === receipt.items.length - 1;
      const shareAbs = isLast
        ? Math.max(targetAbs - runningAbs, 0)
        : rawTotal > 0
          ? Math.round((itemSub / rawTotal) * targetAbs)
          : Math.round(targetAbs / receipt.items.length);
      runningAbs += shareAbs;

      const suggestedMatch = item.suggestedCategory
        ? categories.find((c) => c.name.toLowerCase() === item.suggestedCategory?.toLowerCase())
        : undefined;

      return {
        cleanPayee: `Amazon · ${item.title}`,
        amountCents: sign * shareAbs,
        categoryId: suggestedMatch?.id ?? transaction.categoryId ?? '',
      };
    });

    setSplitRows(rows);
    setSplitMode(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35">
      <div className="absolute inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex items-start justify-between border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] px-5 py-4">
          <div className="min-w-0 pr-3">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {transaction.accountName ?? 'Account'} · {transaction.transactionDate}
            </p>
            <h2 className="mt-0.5 truncate text-base font-semibold text-[var(--text-primary)]">
              {transaction.cleanPayee}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-y-auto px-5 py-4">
          {/* Amount Header */}
          <div className="flex items-baseline justify-between border-b border-[var(--border-subtle)] pb-4">
            <span className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Amount
            </span>
            <span
              className={`num text-2xl font-semibold tracking-tight ${
                transaction.amountCents > 0
                  ? 'text-[var(--accent-text)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {formatCents(transaction.amountCents, { showSign: transaction.amountCents > 0 })}
            </span>
          </div>

          {/* 3-Date & Month-Boundary Control */}
          <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <Calendar className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                Budget Month Assignment
              </span>
              {isShifted && (
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Shifted
                </span>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[var(--text-muted)]">Transaction date</span>
                <p className="num font-medium text-[var(--text-primary)]">
                  {transaction.transactionDate}
                </p>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Bank posted date</span>
                <p className="num font-medium text-[var(--text-primary)]">
                  {transaction.postedDate}
                </p>
              </div>
            </div>

            {suggestion ? (
              <button
                type="button"
                disabled={mutation.isPending}
                onClick={() => quickShiftMonth(suggestion.targetBudgetMonth)}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
              >
                {suggestion.direction === 'prev' ? (
                  <ArrowLeft className="h-3.5 w-3.5" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )}
                Count in {suggestion.targetLabel} instead
              </button>
            ) : (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={mutation.isPending || budgetMonth === prevMonth}
                  onClick={() => setBudgetMonth(prevMonth)}
                  className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                >
                  ← {formatShortMonthLabel(prevMonth)}
                </button>
                <button
                  type="button"
                  disabled={mutation.isPending || budgetMonth === naturalMonth}
                  onClick={() => setBudgetMonth(naturalMonth)}
                  className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                >
                  {formatShortMonthLabel(naturalMonth)}
                </button>
                <button
                  type="button"
                  disabled={mutation.isPending || budgetMonth === nextMonth}
                  onClick={() => setBudgetMonth(nextMonth)}
                  className="flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                >
                  {formatShortMonthLabel(nextMonth)} →
                </button>
              </div>
            )}

            <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Counting in:</span>
              <input
                type="month"
                value={budgetMonth}
                onChange={(e) => setBudgetMonth(e.target.value)}
                className="num rounded border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* Itemized Gmail Receipt & 1-Click Split */}
          {(receipt || isAmazonPayee(transaction.rawPayee || transaction.cleanPayee)) && (
            <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                  <Package className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  Order Receipt
                </span>
                <div className="flex items-center gap-3">
                  {receipt && receipt.items.length >= 2 && !splitMode && (
                    <button
                      type="button"
                      onClick={openSplitFromReceipt}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
                    >
                      <Split className="h-3 w-3" /> Split items
                    </button>
                  )}
                  {receipt && !splitMode && (
                    <button
                      type="button"
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate({ unlinkReceipt: true })}
                      className="text-[11px] text-[var(--text-muted)] hover:text-rose-600"
                    >
                      Unlink
                    </button>
                  )}
                </div>
              </div>

              {receipt ? (
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {receipt.merchant} · Ordered {receipt.orderDate}
                    {receipt.orderId ? ` · #${receipt.orderId}` : ''}
                  </p>
                  {!splitMode ? (
                    <ul className="divide-y divide-[var(--border-subtle)] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      {receipt.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-baseline justify-between gap-2 px-2.5 py-1.5 text-xs"
                        >
                          <span className="text-[var(--text-primary)]">
                            {item.quantity > 1 ? `${item.quantity}x ` : ''}
                            {item.title}
                          </span>
                          <span className="num shrink-0 text-[var(--text-secondary)]">
                            {formatCents(item.unitPriceCents * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="space-y-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-primary)]">
                        Split across categories (tax distributed proportionally):
                      </p>
                      {splitRows.map((row, idx) => (
                        <div key={idx} className="space-y-1 border-t border-[var(--border-subtle)] pt-2 first:border-0 first:pt-0">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-[var(--text-primary)]">
                              {row.cleanPayee}
                            </span>
                            <span className="num shrink-0 text-[var(--text-secondary)]">
                              {formatCents(row.amountCents)}
                            </span>
                          </div>
                          <select
                            value={row.categoryId}
                            onChange={(e) =>
                              setSplitRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, categoryId: e.target.value } : r
                                )
                              )
                            }
                            className="w-full rounded border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
                          >
                            <option value="">Uncategorized</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                      {splitMutation.isError && (
                        <p className="text-[11px] text-rose-600">{splitMutation.error.message}</p>
                      )}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSplitMode(false)}
                          className="rounded border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={splitMutation.isPending}
                          onClick={() => splitMutation.mutate()}
                          className="rounded bg-[var(--accent)] px-3 py-1 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                        >
                          {splitMutation.isPending ? 'Splitting...' : 'Confirm split'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  No receipt linked yet. Connect Gmail in Connections and run Sync &amp; match
                  receipts to pull item names automatically.
                </p>
              )}
            </div>
          )}

          {/* Editable Merchant & Category */}
          <div className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Merchant
              </label>
              <input
                type="text"
                value={cleanPayee}
                onChange={(e) => setCleanPayee(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 text-base text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none md:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 text-base text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none md:text-sm"
              >
                <option value="">Uncategorized</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.bucket.replace('_', ' ')})
                  </option>
                ))}
              </select>

              <label className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={rememberRule}
                  onChange={(e) => setRememberRule(e.target.checked)}
                  className="rounded border-[var(--border)] accent-[var(--accent)]"
                />
                Always categorize future &ldquo;{transaction.rawPayee}&rdquo; charges this way
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">Note</label>
              <textarea
                rows={2}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="Optional note..."
                className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 text-base text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none md:text-sm"
              />
            </div>
          </div>

          {/* Progressive Disclosure: Raw Bank Metadata */}
          <div className="mt-5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
            <p className="font-medium text-[var(--text-secondary)]">Bank Record</p>
            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
              {transaction.rawPayee}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              Source: {transaction.categorySource}
              {transaction.aiConfidence !== null
                ? ` (${Math.round(transaction.aiConfidence * 100)}% confidence)`
                : ''}
              {transaction.isPending ? ' · Pending' : ' · Cleared'}
            </p>
          </div>

          {mutation.isError && (
            <p className="mt-3 text-xs text-rose-600">{mutation.error.message}</p>
          )}

          <div className="mt-auto flex justify-end gap-2 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {mutation.isPending ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
