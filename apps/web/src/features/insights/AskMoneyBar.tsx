import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { RefreshCw, Send, Sparkles, X } from 'lucide-react';
import { formatCents, type AskMoneyResponse, type FlexBucket } from '@budget/shared';
import { api } from '@/lib/api';
import { SimpleMarkdown } from '@/components/SimpleMarkdown';

const STARTER_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Amazon buys (90d)',
    prompt: 'What were my biggest Amazon purchases in the last 90 days?',
  },
  {
    label: 'Recurring bills',
    prompt: 'List my recurring subscriptions and their monthly total',
  },
  {
    label: '30d Flex shifts',
    prompt: 'Where did my Flex spending change most over the last 30 days?',
  },
];

export interface InsightsDrillDownFilter {
  bucket?: FlexBucket | 'uncategorized';
  categoryId?: string;
  search?: string;
  allMonths?: boolean;
}

export function AskMoneyBar({
  onDrillDown,
}: {
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}) {
  const [question, setQuestion] = useState('');
  const [qaResult, setQaResult] = useState<AskMoneyResponse | null>(null);

  const askMutation = useMutation({
    mutationFn: (q: string) => api.askMoney(q),
    onSuccess: (res) => setQaResult(res),
  });

  const submitQuestion = (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 3 || askMutation.isPending) return;
    setQuestion(trimmed);
    askMutation.mutate(trimmed);
  };

  return (
    <section className="rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)] p-3.5 text-[var(--text-hero-primary)] shadow-sm sm:p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="flex items-center gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <Sparkles className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--accent-bar)]" />
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about spending, Amazon, bills..."
            className="w-full rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] py-1.5 pl-8 pr-3 text-base text-[var(--text-hero-primary)] placeholder:text-[var(--text-hero-muted)] focus:border-[var(--accent-bar)] focus:outline-none md:text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={question.trim().length < 3 || askMutation.isPending}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 md:py-1.5"
        >
          {askMutation.isPending ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {askMutation.isPending ? 'Checking...' : 'Ask'}
        </button>
      </form>

      {!qaResult && !askMutation.isPending && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => submitQuestion(item.prompt)}
              className="whitespace-nowrap rounded-md border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-hero-secondary)] transition-colors hover:border-[var(--accent-bar)] hover:text-white"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {askMutation.isError && (
        <p className="mt-2.5 text-xs text-rose-400">{askMutation.error.message}</p>
      )}

      {qaResult && (
        <div className="mt-3 rounded-lg border border-[var(--border-hero)] bg-[var(--bg-hero-subtle)] p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--border-hero)] pb-2">
            <span className="min-w-0 truncate text-[11px] font-medium text-[var(--text-hero-secondary)]">
              Answer · {qaResult.question}
            </span>
            <button
              type="button"
              onClick={() => {
                setQaResult(null);
                setQuestion('');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-hero-muted)] hover:bg-white/10 hover:text-white"
              aria-label="Clear answer"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>

          <SimpleMarkdown content={qaResult.answer} />

          {qaResult.citedTransactions.length > 0 && (
            <div className="mt-3.5 border-t border-[var(--border-hero)] pt-3">
              <p className="text-[11px] font-medium text-[var(--text-hero-muted)]">
                Matching transactions ({qaResult.citedTransactions.length})
              </p>
              <div className="mt-1.5 divide-y divide-[var(--border-hero)]">
                {qaResult.citedTransactions.slice(0, 6).map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onDrillDown({ search: tx.cleanPayee, allMonths: true })}
                    className="flex w-full items-center justify-between gap-3 py-1.5 text-left text-xs hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <span className="num mr-2 text-[11px] text-[var(--text-hero-muted)]">
                        {tx.date}
                      </span>
                      <span className="font-medium text-[var(--text-hero-primary)]">
                        {tx.cleanPayee}
                      </span>
                      {tx.receiptSummary && (
                        <span className="ml-1.5 text-[11px] text-[var(--text-hero-secondary)]">
                          · {tx.receiptSummary}
                        </span>
                      )}
                    </div>
                    <span className="num shrink-0 font-medium text-[var(--text-hero-primary)]">
                      {formatCents(tx.amountCents)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
