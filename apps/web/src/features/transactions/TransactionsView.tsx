import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowLeftRight, Package, Search, X } from 'lucide-react';
import {
  BUCKET_LABELS,
  FLEX_BUCKETS_AZ,
  formatCents,
  formatShortDate,
  formatShortMonthLabel,
  isAmazonPayee,
  toBudgetMonth,
  type Category,
  type FlexBucket,
  type Transaction,
} from '@budget/shared';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { TransactionDrawer } from '@/components/TransactionDrawer';
import { BucketDot } from '@/components/BucketDot';

interface Props {
  budgetMonth: string;
  categories: Category[];
  initialFilter?: {
    bucket?: FlexBucket | 'uncategorized';
    categoryId?: string;
    search?: string;
    allMonths?: boolean;
  } | null;
  onClearInitialFilter?: () => void;
}

const columnHelper = createColumnHelper<Transaction>();

type MobileSortOption = 'date_desc' | 'date_asc' | 'amount_asc' | 'amount_desc' | 'merchant_asc';

function sortingFromOption(opt: MobileSortOption): SortingState {
  switch (opt) {
    case 'date_asc':
      return [{ id: 'transactionDate', desc: false }];
    case 'amount_asc':
      return [{ id: 'amountCents', desc: false }];
    case 'amount_desc':
      return [{ id: 'amountCents', desc: true }];
    case 'merchant_asc':
      return [{ id: 'cleanPayee', desc: false }];
    default:
      return [{ id: 'transactionDate', desc: true }];
  }
}

function optionFromSorting(sorting: SortingState): MobileSortOption {
  const first = sorting[0];
  if (!first) return 'date_desc';
  if (first.id === 'transactionDate') return first.desc ? 'date_desc' : 'date_asc';
  if (first.id === 'amountCents') return first.desc ? 'amount_desc' : 'amount_asc';
  if (first.id === 'cleanPayee') return 'merchant_asc';
  return 'date_desc';
}

export function TransactionsView({
  budgetMonth,
  categories,
  initialFilter,
  onClearInitialFilter,
}: Props) {
  const [scopeAllMonths, setScopeAllMonths] = useState(Boolean(initialFilter?.allMonths));
  const [search, setSearch] = useState(initialFilter?.search ?? '');
  const [bucket, setBucket] = useState<string>(initialFilter?.bucket ?? 'all');
  const [categoryId, setCategoryId] = useState<string>(initialFilter?.categoryId ?? '');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'transactionDate', desc: true }]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  useEffect(() => {
    if (!initialFilter) return;
    setScopeAllMonths(Boolean(initialFilter.allMonths));
    setSearch(initialFilter.search ?? '');
    setBucket(initialFilter.bucket ?? 'all');
    setCategoryId(initialFilter.categoryId ?? '');
    onClearInitialFilter?.();
  }, [initialFilter, onClearInitialFilter]);

  const activeMonth = scopeAllMonths ? undefined : budgetMonth;

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.transactions({ month: activeMonth, bucket, categoryId, search }),
    queryFn: () =>
      api.getTransactions({
        month: activeMonth,
        bucket: bucket === 'all' ? undefined : bucket,
        categoryId: categoryId || undefined,
        search: search || undefined,
      }),
  });

  const rows = data?.transactions ?? [];

  const columns = useMemo(
    () => [
      columnHelper.accessor('transactionDate', {
        header: 'Date',
        cell: (info) => {
          const tx = info.row.original;
          const isShifted = tx.budgetMonth !== toBudgetMonth(tx.transactionDate);
          return (
            <div className="num flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <span>{tx.transactionDate}</span>
              {isShifted && (
                <span
                  className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                  title={`Counted in ${formatShortMonthLabel(tx.budgetMonth)}`}
                >
                  <ArrowLeftRight className="h-2.5 w-2.5" />
                  {formatShortMonthLabel(tx.budgetMonth)}
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('cleanPayee', {
        header: 'Merchant',
        cell: (info) => {
          const tx = info.row.original;
          const isAmazon = isAmazonPayee(tx.rawPayee || tx.cleanPayee);
          return (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {tx.cleanPayee}
                </span>
                {tx.isPending && (
                  <span className="rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                    Pending
                  </span>
                )}
                {isAmazon && !tx.matchedReceiptId && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                    <Package className="h-2.5 w-2.5" />
                    Unmatched
                  </span>
                )}
              </div>
              {(tx.receiptSummary || tx.memo) && (
                <p className="truncate text-xs text-[var(--text-muted)]">
                  {tx.receiptSummary ?? tx.memo}
                </p>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('categoryName', {
        header: 'Category',
        cell: (info) => {
          const tx = info.row.original;
          if (tx.isTransfer) {
            return <span className="text-xs text-[var(--text-muted)]">Transfer</span>;
          }
          return tx.categoryName ? (
            <span className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
              <BucketDot bucket={tx.categoryBucket} />
              {tx.categoryName}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-xs text-rose-700 dark:text-rose-300">
              <BucketDot bucket={null} />
              Uncategorized
            </span>
          );
        },
      }),
      columnHelper.accessor('accountName', {
        header: 'Account',
        cell: (info) => (
          <span className="text-xs text-[var(--text-muted)]">{info.getValue() ?? '—'}</span>
        ),
      }),
      columnHelper.accessor('amountCents', {
        header: () => <div className="text-right">Amount</div>,
        cell: (info) => {
          const val = info.getValue();
          return (
            <div
              className={`num text-right text-sm font-medium ${
                val > 0 ? 'text-[var(--accent-text)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {formatCents(val, { showSign: val > 0 })}
            </div>
          );
        },
      }),
    ],
    []
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const sortedRows = table.getRowModel().rows;
  const hasActiveFilter = bucket !== 'all' || Boolean(categoryId) || Boolean(search);

  const visibleCategories = useMemo(() => {
    const filtered =
      bucket === 'all'
        ? categories
        : bucket === 'uncategorized'
          ? []
          : categories.filter((c) => c.bucket === bucket);
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  }, [categories, bucket]);

  return (
    <div className="space-y-4">
      {/* Compact Filter Bar — 2 flush rows on mobile, single row on desktop */}
      <div className="space-y-2 md:flex md:items-center md:gap-2 md:space-y-0">
        <div className="flex items-center gap-2 md:contents">
          <div className="relative min-w-0 flex-1 md:order-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, item, memo..."
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] py-1.5 pl-8 pr-7 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none md:text-xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setScopeAllMonths((v) => !v)}
            className={`shrink-0 rounded-md border px-3 py-2 text-xs font-medium transition-colors md:order-4 md:py-1.5 ${
              scopeAllMonths
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {scopeAllMonths ? 'All months' : formatShortMonthLabel(budgetMonth)}
          </button>
        </div>

        <div
          className={`grid gap-2 md:contents ${
            bucket === 'uncategorized' ? 'grid-cols-2' : 'grid-cols-3'
          }`}
        >
          <select
            value={bucket}
            onChange={(e) => {
              const nextBucket = e.target.value;
              setBucket(nextBucket);
              if (
                categoryId &&
                nextBucket !== 'all' &&
                !categories.some((c) => c.id === categoryId && c.bucket === nextBucket)
              ) {
                setCategoryId('');
              }
            }}
            aria-label="Filter by bucket"
            className="w-full min-w-0 truncate rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1.5 text-base text-[var(--text-primary)] md:order-2 md:w-auto md:px-2.5 md:text-xs"
          >
            <option value="all">Buckets</option>
            {FLEX_BUCKETS_AZ.map((b) => (
              <option key={b} value={b}>
                {BUCKET_LABELS[b]}
              </option>
            ))}
            <option value="uncategorized">Uncategorized</option>
          </select>

          {bucket !== 'uncategorized' && (
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Filter by category"
              className="w-full min-w-0 truncate rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1.5 text-base text-[var(--text-primary)] md:order-3 md:w-auto md:px-2.5 md:text-xs"
            >
              <option value="">Categories</option>
              {visibleCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={optionFromSorting(sorting)}
            onChange={(e) => setSorting(sortingFromOption(e.target.value as MobileSortOption))}
            aria-label="Sort transactions"
            className="w-full min-w-0 truncate rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-2 py-1.5 text-base text-[var(--text-primary)] md:hidden"
          >
            <option value="date_desc">Newest</option>
            <option value="date_asc">Oldest</option>
            <option value="amount_asc">Largest</option>
            <option value="amount_desc">Inflows</option>
            <option value="merchant_asc">A–Z</option>
          </select>
        </div>

        {hasActiveFilter && (
          <div className="flex justify-end md:order-5">
            <button
              type="button"
              onClick={() => {
                setBucket('all');
                setCategoryId('');
                setSearch('');
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] md:py-1.5"
            >
              <X className="h-3.5 w-3.5" /> Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Responsive Ledger Container */}
      <div className="surface-panel overflow-hidden rounded-xl">
        {/* Mobile (<768px): Zero-Swipe 2-Line List Rows */}
        <div className="divide-y divide-[var(--border-subtle)] md:hidden">
          {isLoading ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
              Loading transactions...
            </p>
          ) : sortedRows.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
              No transactions match this filter.
            </p>
          ) : (
            sortedRows.map((row) => {
              const tx = row.original;
              const isShifted = tx.budgetMonth !== toBudgetMonth(tx.transactionDate);
              const isAmazon = isAmazonPayee(tx.rawPayee || tx.cleanPayee);
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setSelectedTx(tx)}
                  className="block w-full px-4 py-3 text-left transition-colors hover:bg-[var(--bg-hover)] active:bg-[var(--bg-hover)]"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {tx.cleanPayee}
                    </span>
                    <span
                      className={`num shrink-0 text-sm font-semibold ${
                        tx.amountCents > 0
                          ? 'text-[var(--accent-text)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {formatCents(tx.amountCents, { showSign: tx.amountCents > 0 })}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-muted)]">
                    <span className="num shrink-0">{formatShortDate(tx.transactionDate)}</span>
                    {isShifted && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1 py-0.2 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                        <ArrowLeftRight className="h-2.5 w-2.5" />
                        {formatShortMonthLabel(tx.budgetMonth)}
                      </span>
                    )}
                    <span>·</span>
                    {tx.isTransfer ? (
                      <span>Transfer</span>
                    ) : tx.categoryName ? (
                      <span className="inline-flex min-w-0 items-center gap-1 text-[var(--text-secondary)]">
                        <BucketDot bucket={tx.categoryBucket} />
                        <span className="truncate">{tx.categoryName}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300">
                        <BucketDot bucket={null} />
                        Uncategorized
                      </span>
                    )}
                    {tx.isPending && (
                      <span className="rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                        Pending
                      </span>
                    )}
                    {isAmazon && !tx.matchedReceiptId && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                        <Package className="h-2.5 w-2.5" />
                        Unmatched
                      </span>
                    )}
                  </div>

                  {(tx.receiptSummary || tx.memo) && (
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {tx.receiptSummary ?? tx.memo}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Desktop (>=768px): Full Sortable Ledger Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr
                  key={hg.id}
                  className="border-b border-[var(--border)] bg-[var(--bg-surface-subtle)]"
                >
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      onClick={header.column.getToggleSortingHandler()}
                      className="cursor-pointer select-none px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                    Loading transactions...
                  </td>
                </tr>
              ) : sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                    No transactions match this filter.
                  </td>
                </tr>
              ) : (
                sortedRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedTx(row.original)}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-2.5 text-sm">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <TransactionDrawer
        transaction={selectedTx}
        categories={categories}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}
