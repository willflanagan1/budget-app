import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, RefreshCw, Trash2 } from 'lucide-react';
import { formatCents, type Account, type ConnectorInfo } from '@budget/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';
import { StatusBadge } from '@/components/ui/Panel';

function defaultThirtyDaysAgo(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

interface Props {
  connector?: ConnectorInfo;
  accounts: Account[];
  isSyncing: boolean;
  onSync: (connectionId: string, full?: boolean) => void;
  onDisconnect: (connectionId: string) => void;
  onStatus: (msg: string) => void;
}

export function SimpleFinCard({
  connector,
  accounts,
  isSyncing,
  onSync,
  onDisconnect,
  onStatus,
}: Props) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState('');
  const [sinceDate, setSinceDate] = useState(defaultThirtyDaysAgo());
  const [showGuide, setShowGuide] = useState(false);

  const connect = useMutation({
    mutationFn: () =>
      api.connectSimpleFin({
        setupTokenOrAccessUrl: token.trim(),
        sinceDate: sinceDate || undefined,
        autoCategorize: true,
      }),
    onSuccess: (res) => {
      setToken('');
      const r = res.syncResult;
      const parts = [
        `SimpleFIN connected (${r.accountsSynced} accounts)`,
        `${r.newTransactionsInserted} new transaction(s)`,
      ];
      if (r.duplicatesSkipped > 0) parts.push(`${r.duplicatesSkipped} duplicate(s) skipped`);
      if (r.autoCategorized > 0) parts.push(`${r.autoCategorized} auto-categorized by Gemini`);
      onStatus(`${parts.join(' · ')}.`);
      void invalidateFinancialData(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
  });

  const autoCat = connector?.config?.autoCategorize !== false;

  return (
    <section className="surface-panel rounded-xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              SimpleFIN Direct Bank Sync
            </h3>
            <StatusBadge connected={connector?.status === 'connected'} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Direct read-only bank sync via SimpleFIN Bridge (~$1.50/mo). Preserves purchase date (
            <code>transacted_at</code>) and bank settlement date (<code>posted</code>), deduplicates
            overlapping feeds, and auto-categorizes new charges with Gemini.
          </p>
        </div>

        {connector?.connectionId && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onSync(connector.connectionId!)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing...' : 'Sync banks'}
            </button>
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onSync(connector.connectionId!, true)}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              Full re-sync
            </button>
            <button
              type="button"
              onClick={() => onDisconnect(connector.connectionId!)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-rose-600"
              aria-label="Disconnect SimpleFIN"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {connector?.connectionId && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-xs">
          <div>
            <strong className="text-[var(--text-primary)]">{connector.label}</strong>
            {connector.lastSyncedAt && (
              <span className="ml-2 text-[var(--text-muted)]">
                · Last synced {new Date(connector.lastSyncedAt).toLocaleString()}
              </span>
            )}
          </div>
          <label className="flex items-center gap-2 text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={autoCat}
              onChange={(e) =>
                api
                  .updateConnectionConfig(connector.connectionId!, {
                    autoCategorize: e.target.checked,
                  })
                  .then(() => queryClient.invalidateQueries({ queryKey: queryKeys.connections }))
              }
              className="rounded accent-[var(--accent)]"
            />
            Auto-categorize new transactions with Gemini
          </label>
        </div>
      )}

      {accounts.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border-subtle)]">
          <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            Synced Accounts ({accounts.length})
          </div>
          <div className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-[var(--text-primary)]">{acc.name}</span>
                  <span className="ml-2 text-[11px] text-[var(--text-muted)]">{acc.type}</span>
                </div>
                <span className="num shrink-0 font-medium text-[var(--text-primary)]">
                  {formatCents(acc.balanceCents)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="text-xs font-medium text-[var(--accent-text)] hover:underline"
        >
          {showGuide ? 'Hide SimpleFIN setup steps' : 'How to connect SimpleFIN Bridge (2 min)'}
        </button>

        {showGuide && (
          <ol className="list-decimal space-y-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-3.5 pl-7 text-xs text-[var(--text-secondary)]">
            <li>
              Sign in at <strong>beta-bridge.simplefin.org</strong> and link your checking, savings,
              and credit card accounts.
            </li>
            <li>
              Go to <strong>Apps → + New Connection</strong> to generate a one-time{' '}
              <strong>Setup Token</strong>.
            </li>
            <li>
              Paste that Setup Token below. Our backend claims it once, encrypts the permanent
              Access URL with AES-256-GCM, and deduplicates overlapping history automatically.
            </li>
          </ol>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-xs text-[var(--text-secondary)] sm:col-span-2">
            SimpleFIN Setup Token
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste Base64 Setup Token from SimpleFIN Bridge..."
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
          <label className="block text-xs text-[var(--text-secondary)]">
            Import transactions since
            <input
              type="date"
              value={sinceDate}
              onChange={(e) => setSinceDate(e.target.value)}
              className="num mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)]"
            />
          </label>
        </div>

        {connect.isError && <p className="text-xs text-rose-600">{connect.error.message}</p>}

        <button
          type="button"
          disabled={token.trim().length < 16 || connect.isPending}
          onClick={() => connect.mutate()}
          className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          {connect.isPending ? 'Claiming token & syncing banks...' : 'Connect & sync SimpleFIN'}
        </button>
      </div>
    </section>
  );
}
