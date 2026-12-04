import { useMutation } from '@tanstack/react-query';
import { Database, Download, Upload } from 'lucide-react';
import { api } from '@/lib/api';

export function DatabaseBackupCard({ onStatus }: { onStatus: (msg: string) => void }) {
  const restore = useMutation({
    mutationFn: (file: File) => api.restoreDatabase(file),
    onSuccess: (res) => {
      const kb = Math.round(res.bytes / 1024);
      onStatus(
        res.restarting
          ? `Database restored (${kb} KB). Server is restarting — refresh in ~5 seconds.`
          : `Database restored (${kb} KB). Restart the server and refresh to load the restored data.`
      );
    },
  });

  return (
    <section className="surface-panel rounded-xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Database Backup &amp; Restore
            </h3>
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Download a portable copy of your SQLite ledger (<code>budget.db</code>) or restore from
            a local backup file.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/admin/backup-db"
            download
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download backup
          </a>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
            <Upload className="h-3.5 w-3.5" />
            {restore.isPending ? 'Restoring...' : 'Restore .db file'}
            <input
              type="file"
              accept=".db,.sqlite,.sqlite3"
              disabled={restore.isPending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (
                  window.confirm(
                    `Replace the server database with "${file.name}" (${Math.round(file.size / 1024)} KB)?`
                  )
                ) {
                  restore.mutate(file);
                }
              }}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {restore.isError && <p className="mt-2.5 text-xs text-rose-600">{restore.error.message}</p>}
    </section>
  );
}
