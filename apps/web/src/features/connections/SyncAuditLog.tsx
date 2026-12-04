import { formatCompactDateTime, type SyncRunRecord } from '@budget/shared';
import { Panel } from '@/components/ui/Panel';

function statusColor(status: SyncRunRecord['status']): string {
  if (status === 'success') return 'text-[var(--accent-text)]';
  if (status === 'error') return 'text-rose-600 dark:text-rose-400';
  return 'text-[var(--text-muted)]';
}

export function SyncAuditLog({ syncRuns }: { syncRuns: SyncRunRecord[] }) {
  if (syncRuns.length === 0) return null;

  return (
    <Panel title="Sync Audit Log">
      {/* Mobile (<768px): Zero-Swipe 2-Line Activity Rows */}
      <div className="divide-y divide-[var(--border-subtle)] md:hidden">
        {syncRuns.map((run) => (
          <div key={run.id} className="px-4 py-3 text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {run.connectorId}
                </span>
                <span className={`font-medium ${statusColor(run.status)}`}>{run.status}</span>
              </div>
              <span className="num shrink-0 text-[var(--text-secondary)]">
                {run.itemsSynced} {run.itemsSynced === 1 ? 'item' : 'items'}
              </span>
            </div>
            <p className="num mt-0.5 text-[11px] text-[var(--text-muted)]">
              {formatCompactDateTime(run.startedAt)}
            </p>
            {run.errorMessage && (
              <p className="mt-1 break-words text-[11px] text-rose-600 dark:text-rose-400">
                {run.errorMessage}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Desktop (>=768px): 4-Column Audit Table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--bg-surface-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
              <th className="px-5 py-2">Connector</th>
              <th className="px-3 py-2">Status</th>
              <th className="num px-3 py-2 text-right">Items</th>
              <th className="px-5 py-2 text-right">Started</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {syncRuns.map((run) => (
              <tr key={run.id}>
                <td className="px-5 py-2.5 font-mono text-[var(--text-primary)]">
                  {run.connectorId}
                </td>
                <td className="px-3 py-2.5">
                  <span className={statusColor(run.status)}>
                    {run.status}
                    {run.errorMessage ? ` — ${run.errorMessage}` : ''}
                  </span>
                </td>
                <td className="num px-3 py-2.5 text-right text-[var(--text-secondary)]">
                  {run.itemsSynced}
                </td>
                <td className="num px-5 py-2.5 text-right text-[var(--text-muted)]">
                  {new Date(run.startedAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
