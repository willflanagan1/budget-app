import { AlertTriangle, ArrowUpRight, CheckCircle2, Info, RefreshCw, Sparkles } from 'lucide-react';
import type { AiBriefing } from '@budget/shared';
import { Panel } from '@/components/ui/Panel';
import type { InsightsDrillDownFilter } from './AskMoneyBar';

interface Props {
  briefing: AiBriefing | null;
  isGenerating: boolean;
  errorMessage?: string | null;
  onGenerate: () => void;
  onDrillDown: (filter: InsightsDrillDownFilter) => void;
}

export function BriefingTab({
  briefing,
  isGenerating,
  errorMessage,
  onGenerate,
  onDrillDown,
}: Props) {
  return (
    <Panel
      title="AI Spending Briefing"
      action={
        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerate}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} />
          {isGenerating ? 'Generating...' : briefing ? 'Refresh briefing' : 'Generate briefing'}
        </button>
      }
    >
      <div className="p-5">
        {errorMessage && <p className="mb-3 text-xs text-rose-600">{errorMessage}</p>}

        {!briefing ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
            <p>
              Generate a concise, numbers-first briefing summarizing your rolling 30-day shifts,
              notable purchases, and recurring price changes.
            </p>
            <button
              type="button"
              disabled={isGenerating}
              onClick={onGenerate}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generate briefing
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">{briefing.headline}</p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Updated {new Date(briefing.generatedAt).toLocaleString()}
              </p>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
              {briefing.callouts.map((c, idx) => {
                const clickable = Boolean(c.categoryId || c.searchQuery);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!clickable}
                    onClick={() =>
                      clickable &&
                      onDrillDown({
                        categoryId: c.categoryId ?? undefined,
                        search: !c.categoryId ? c.searchQuery ?? undefined : undefined,
                        allMonths: true,
                      })
                    }
                    className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left ${
                      clickable
                        ? 'transition-colors hover:bg-[var(--bg-hover)]'
                        : 'disabled:cursor-default'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {c.severity === 'positive' && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                      )}
                      {c.severity === 'attention' && (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      )}
                      {c.severity === 'info' && (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-[var(--text-primary)]">{c.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{c.detail}</p>
                      </div>
                    </div>
                    {clickable && (
                      <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
