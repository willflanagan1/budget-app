import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { parseDollarsToCents, type Category, type FlexBucket } from '@budget/shared';
import { api } from '@/lib/api';
import { BucketDot } from './BucketDot';
import { CategoryRedoModal } from './CategoryRedoModal';

interface Props {
  open: boolean;
  categories: Category[];
  onClose: () => void;
}

const BUCKET_OPTIONS: Array<{ value: FlexBucket; label: string }> = [
  { value: 'flex', label: 'Flex' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'savings', label: 'Savings' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

export function CategoryBucketModal({ open, categories, onClose }: Props) {
  const queryClient = useQueryClient();
  const [redoOpen, setRedoOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBucket, setNewBucket] = useState<FlexBucket>('savings');
  const [newTarget, setNewTarget] = useState('');

  const createCat = useMutation({
    mutationFn: () =>
      api.createCategory({
        name: newName.trim(),
        bucket: newBucket,
        monthlyTargetCents: newTarget.trim() ? parseDollarsToCents(newTarget) : null,
      }),
    onSuccess: () => {
      setNewName('');
      setNewTarget('');
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['budget'] });
      queryClient.invalidateQueries({ queryKey: ['trends'] });
    },
  });

  const updateCat = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof api.updateCategory>[1];
    }) => api.updateCategory(id, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['budget'] });
      queryClient.invalidateQueries({ queryKey: ['trends'] });
    },
  });

  const deleteCat = useMutation({
    mutationFn: (id: string) => api.deleteCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['categories'] });
      queryClient.invalidateQueries({ queryKey: ['budget'] });
      queryClient.invalidateQueries({ queryKey: ['trends'] });
    },
  });

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    createCat.mutate();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Buckets &amp; Pinned Watchlists
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Add categories (like House Fund or Emergency Savings), assign buckets, and pin 2–3
              Watchlist targets.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Inline Add Category Form */}
        <form
          onSubmit={handleAdd}
          className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-surface-subtle)]/60 px-5 py-3"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New category (e.g. House Fund, Emergency Savings)"
            className="min-w-[180px] flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
          <select
            value={newBucket}
            onChange={(e) => setNewBucket(e.target.value as FlexBucket)}
            className="rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          >
            {BUCKET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            step={25}
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value)}
            placeholder="$/mo"
            className="num w-20 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1.5 text-right text-xs text-[var(--text-primary)]"
            aria-label="Monthly target in dollars"
          />
          <button
            type="submit"
            disabled={!newName.trim() || createCat.isPending}
            className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        <div className="flex-1 overflow-y-auto">
          {BUCKET_OPTIONS.map((section) => {
            const items = categories
              .filter((c) => c.bucket === section.value)
              .sort((a, b) => {
                if (a.isWatchlist !== b.isWatchlist) return a.isWatchlist ? -1 : 1;
                return a.name.localeCompare(b.name);
              });
            if (items.length === 0) return null;

            return (
              <div key={section.value}>
                <div className="sticky top-0 z-10 flex items-center justify-between border-y border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-5 py-1.5 first:border-t-0">
                  <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    <BucketDot bucket={section.value} />
                    {section.label}
                  </span>
                  <span className="num text-[11px] text-[var(--text-muted)]">{items.length}</span>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] px-5">
                  {items.map((cat) => {
                    const showTargetInput =
                      cat.isWatchlist ||
                      cat.bucket === 'fixed' ||
                      cat.bucket === 'savings';

                    return (
                      <div
                        key={cat.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[var(--text-primary)]">
                            {cat.name}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={cat.bucket}
                            onChange={(e) =>
                              updateCat.mutate({
                                id: cat.id,
                                input: { bucket: e.target.value as FlexBucket },
                              })
                            }
                            className="rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            {BUCKET_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {cat.bucket === 'flex' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateCat.mutate({
                                  id: cat.id,
                                  input: {
                                    isWatchlist: !cat.isWatchlist,
                                    monthlyTargetCents:
                                      !cat.isWatchlist && !cat.monthlyTargetCents
                                        ? 30000
                                        : cat.monthlyTargetCents,
                                  },
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                                cat.isWatchlist
                                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                              }`}
                              title="Pin to Watchlists on Budget home"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {cat.isWatchlist ? 'Watching' : 'Watch'}
                            </button>
                          )}

                          {showTargetInput && (
                            <input
                              type="number"
                              min={0}
                              step={25}
                              placeholder="$/mo"
                              defaultValue={
                                cat.monthlyTargetCents
                                  ? Math.round(cat.monthlyTargetCents / 100)
                                  : ''
                              }
                              onBlur={(e) => {
                                const val = e.target.value.trim();
                                updateCat.mutate({
                                  id: cat.id,
                                  input: {
                                    monthlyTargetCents: val ? parseDollarsToCents(val) : null,
                                  },
                                });
                              }}
                              className="num w-20 rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1.5 text-right text-xs text-[var(--text-primary)]"
                              aria-label={`Monthly target for ${cat.name}`}
                            />
                          )}

                          <button
                            type="button"
                            onClick={() => deleteCat.mutate(cat.id)}
                            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-rose-600"
                            title={`Delete ${cat.name}`}
                            aria-label={`Delete ${cat.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--bg-surface-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={() => setRedoOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:border-[var(--accent)]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Redo categories with Gemini
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            Done
          </button>
        </div>
      </div>

      <CategoryRedoModal
        open={redoOpen}
        onClose={() => {
          setRedoOpen(false);
        }}
      />
    </div>
  );
}
