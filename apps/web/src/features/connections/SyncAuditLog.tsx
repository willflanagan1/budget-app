import type { SyncRunRecord } from '@budget/shared';
import { Panel } from '@/components/ui/Panel';

export function SyncAuditLog({ syncRuns }: { syncRuns: SyncRunRecord[] }) {
  if (syncRuns.length === 0) return null;

  return (
    <Panel title="Sync Audit Log">
      <div className="overflow-x-auto">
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
                  <span
                    className={
                      run.status === 'success'
                        ? 'text-[var(--accent-text)]'
                        : run.status === 'error'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[var(--text-muted)]'
                    }
                  >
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
