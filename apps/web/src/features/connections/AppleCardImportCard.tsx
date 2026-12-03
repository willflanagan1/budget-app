import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Upload } from 'lucide-react';
import type { ConnectorInfo } from '@budget/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';
import { StatusBadge } from '@/components/ui/Panel';

interface Props {
  connector?: ConnectorInfo;
  onStatus: (msg: string) => void;
}

export function AppleCardImportCard({ connector, onStatus }: Props) {
  const queryClient = useQueryClient();
  const [dragOver, setDragOver] = useState(false);

  const importCsv = useMutation({
    mutationFn: (input: { csvText: string; fileName?: string }) => api.importAppleCardCsv(input),
    onSuccess: (res) => {
      const parts = [
        `Apple Card CSV imported (${res.rowsParsed} rows)`,
        `${res.newTransactionsInserted} new transaction(s)`,
      ];
      if (res.duplicatesSkipped > 0) parts.push(`${res.duplicatesSkipped} duplicate(s) skipped`);
      if (res.autoCategorized > 0) parts.push(`${res.autoCategorized} categorized by Gemini`);
      if (res.receiptsMatched > 0) parts.push(`${res.receiptsMatched} receipt(s) matched`);
      onStatus(`${parts.join(' · ')}.`);
      void invalidateFinancialData(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
  });

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const csvText = await file.text();
    importCsv.mutate({ csvText, fileName: file.name });
  };

  return (
    <section className="surface-panel rounded-xl p-5">
      <div>
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-[var(--accent-text)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Apple Card (CSV Statement Import)
          </h3>
          <StatusBadge
            connected={Boolean(connector?.lastSyncedAt)}
            connectedLabel="Active"
            disconnectedLabel="Ready"
          />
        </div>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Export your monthly CSV from{' '}
          <strong>Apple Wallet → Apple Card → Card Balance → Statement → Export</strong> (or{' '}
          <code>card.apple.com</code>). Preserves both <code>Transaction Date</code> and{' '}
          <code>Clearing Date</code>, flags payments as Transfers, skips duplicates, and
          auto-categorizes with Gemini.
        </p>
        {connector?.lastSyncedAt && (
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            Last import: <strong className="text-[var(--text-primary)]">{connector.label}</strong>{' '}
            <span className="text-[var(--text-muted)]">
              · {new Date(connector.lastSyncedAt).toLocaleString()}
            </span>
          </p>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void handleFile(e.dataTransfer.files[0]);
        }}
        className={`mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
          dragOver
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border)] bg-[var(--bg-surface-subtle)]'
        }`}
      >
        <Upload className="h-4 w-4 text-[var(--text-muted)]" />
        <p className="mt-1.5 text-xs font-medium text-[var(--text-primary)]">
          {importCsv.isPending
            ? 'Importing & categorizing Apple Card statement...'
            : 'Drag & drop an Apple Card .csv statement here'}
        </p>
        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={importCsv.isPending}
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="hidden"
          />
          Choose CSV file
        </label>
        {importCsv.isError && (
          <p className="mt-2 text-xs text-rose-600">{importCsv.error.message}</p>
        )}
      </div>
    </section>
  );
}
