import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { parseDollarsToCents, type FlexBucket, type ProposedCategory } from '@budget/shared';
import { api } from '@/lib/api';
import { BucketDot } from './BucketDot';

interface Props {
  open: boolean;
  onClose: () => void;
}

const BUCKET_OPTIONS: Array<{ value: FlexBucket; label: string }> = [
  { value: 'flex', label: 'Flex' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'savings', label: 'Savings' },
  { value: 'income', label: 'Income' },
];

export function CategoryRedoModal({ open, onClose }: Props) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ProposedCategory[]>([]);
  const [analyzedCount, setAnalyzedCount] = useState<number | null>(null);
  const [doneSummary, setDoneSummary] = useState<string | null>(null);

  const proposeMutation = useMutation({
    mutationFn: () => api.proposeCleanCategories(),
    onSuccess: (res) => {
      setDraft(res.proposed);
      setAnalyzedCount(res.analyzedTransactions);
      setDoneSummary(null);
    },
  });

  const applyAndCategorize = useMutation({
    mutationFn: async () => {
      const applied = await api.applyCleanCategories(draft);
      const recat = await api.recategorizeTransactions(false);
      return { applied, recat };
    },
    onSuccess: ({ applied, recat }) => {
      queryClient.invalidateQueries();
      setDoneSummary(
        `Applied ${applied.categoriesCreated} clean categories and categorized ${recat.aiCategorized + recat.rulesMatched} transactions (${recat.lowConfidenceCount} flagged in Needs Attention).`
      );
    },
  });

  if (!open) return null;

  const updateRow = (index: number, patch: Partial<ProposedCategory>) => {
    setDraft((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const removeRow = (index: number) => {
    setDraft((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addRow = () => {
    setDraft((prev) => [
      ...prev,
      {
        name: 'New Category',
        groupName: 'Flex Everyday',
        bucket: 'flex',
        isWatchlist: false,
        monthlyTargetCents: null,
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex items-start justify-between border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] px-5 py-4">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
              Redo Categories with Gemini
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Design a clean 12–18 category Flex taxonomy tailored to your real spending and
              matched Amazon receipts, then re-categorize your history.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {doneSummary && (
            <div className="mb-4 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3.5 text-xs font-medium text-[var(--accent-text)]">
              {doneSummary}
            </div>
          )}

          {draft.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Let Gemini design your clean Flex category set
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-muted)]">
                Tip: Sync Gmail receipts first if you want your Amazon orders broken into real
                items before proposing categories. Nothing changes until you review and approve the
                list.
              </p>
              <button
                type="button"
                disabled={proposeMutation.isPending}
                onClick={() => proposeMutation.mutate()}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {proposeMutation.isPending
                  ? 'Analyzing spending history...'
                  : 'Analyze my spending with Gemini'}
              </button>
              {proposeMutation.isError && (
                <p className="mt-3 text-xs text-rose-600">{proposeMutation.error.message}</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  Proposed <strong>{draft.length}</strong> clean categories from{' '}
                  <strong className="num">{analyzedCount ?? 0}</strong> transactions. Edit freely
                  before applying:
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                  <button
                    type="button"
                    disabled={proposeMutation.isPending}
                    onClick={() => proposeMutation.mutate()}
                    className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Re-propose
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border)]">
                {draft.map((cat, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-xs">
                    <BucketDot bucket={cat.bucket} />
                    <input
                      type="text"
                      value={cat.name}
                      onChange={(e) => updateRow(idx, { name: e.target.value })}
                      className="min-w-[140px] flex-1 rounded border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1 text-xs font-medium text-[var(--text-primary)]"
                    />
                    <select
                      value={cat.bucket}
                      onChange={(e) => updateRow(idx, { bucket: e.target.value as FlexBucket })}
                      className="rounded border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)]"
                    >
                      {BUCKET_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        updateRow(idx, {
                          isWatchlist: !cat.isWatchlist,
                          monthlyTargetCents:
                            !cat.isWatchlist && !cat.monthlyTargetCents
                              ? 30000
                              : cat.monthlyTargetCents,
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                        cat.isWatchlist
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      {cat.isWatchlist ? 'Watch' : 'Off'}
                    </button>
                    {cat.isWatchlist && (
                      <input
                        type="number"
                        min={0}
                        step={25}
                        defaultValue={
                          cat.monthlyTargetCents ? Math.round(cat.monthlyTargetCents / 100) : 300
                        }
                        onBlur={(e) =>
                          updateRow(idx, {
                            monthlyTargetCents: parseDollarsToCents(e.target.value || '0'),
                          })
                        }
                        className="num w-20 rounded border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1 text-right text-xs text-[var(--text-primary)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-rose-600"
                      aria-label="Remove category"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {cat.rationale && (
                      <p className="w-full pl-3.5 text-[11px] text-[var(--text-muted)]">
                        {cat.rationale}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {applyAndCategorize.isError && (
                <p className="text-xs text-rose-600">{applyAndCategorize.error.message}</p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-surface-subtle)] px-5 py-3">
          <p className="text-[11px] text-[var(--text-muted)]">
            New transactions will automatically categorize into this Flex taxonomy.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              Close
            </button>
            {draft.length > 0 && (
              <button
                type="button"
                disabled={applyAndCategorize.isPending}
                onClick={() => applyAndCategorize.mutate()}
                className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {applyAndCategorize.isPending
                  ? 'Applying & categorizing...'
                  : 'Apply & re-categorize history'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
