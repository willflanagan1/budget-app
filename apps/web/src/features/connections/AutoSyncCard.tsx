import { Clock, RefreshCw } from 'lucide-react';
import type { AutoSyncStatus } from '@budget/shared';

interface Props {
  autoSync?: AutoSyncStatus;
  isSyncingAll: boolean;
  onSyncAll: () => void;
}

export function AutoSyncCard({ autoSync, isSyncingAll, onSyncAll }: Props) {
  const busy = isSyncingAll || Boolean(autoSync?.isRunning);
  const last = autoSync?.lastRun;

  return (
    <section className="rounded-xl border border-[var(--border-hero)] bg-[var(--bg-hero)] p-5 text-[var(--text-hero-primary)] shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--accent-bar)]" />
            <h3 className="text-sm font-semibold">Automatic Sync &amp; Enrichment</h3>
            <span className="rounded border border-emerald-400/25 bg-emerald-400/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              {autoSync?.enabled ? `Every ${autoSync.intervalHours}h` : 'Manual'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--text-hero-secondary)]">
            Runs SimpleFIN bank sync → Gmail Amazon receipt matching → Gemini categorization
            automatically in sequence.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={onSyncAll}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          {busy ? 'Syncing everything...' : 'Sync all now'}
        </button>
      </div>

      <div className="num mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-[var(--border-hero)] pt-3 text-[11px] text-[var(--text-hero-muted)]">
        {autoSync?.nextRunAt && (
          <span>
            Next automatic run:{' '}
            <strong className="font-medium text-[var(--text-hero-secondary)]">
              {new Date(autoSync.nextRunAt).toLocaleString()}
            </strong>
          </span>
        )}
        {last && (
          <span>
            Last run ({last.trigger}):{' '}
            <strong className="font-medium text-[var(--text-hero-secondary)]">
              {new Date(last.finishedAt).toLocaleString()}
            </strong>{' '}
            · {last.newTransactionsInserted} new tx · {last.receiptsMatched} receipts matched ·{' '}
            {last.autoCategorized} categorized
            {last.errors.length > 0 ? ` · ${last.errors.length} error(s)` : ''}
          </span>
        )}
      </div>
    </section>
  );
}
