import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import type { ConnectorInfo } from '@budget/shared';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';
import { StatusBadge } from '@/components/ui/Panel';

interface Props {
  connector?: ConnectorInfo;
  onOpenRedoModal: () => void;
  onDisconnect: (connectionId: string) => void;
  onStatus: (msg: string) => void;
}

export function GeminiCard({ connector, onOpenRedoModal, onDisconnect, onStatus }: Props) {
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState('');

  const connect = useMutation({
    mutationFn: () => api.connectGemini({ apiKey: apiKey.trim() }),
    onSuccess: (res) => {
      setApiKey('');
      onStatus(`Connected ${res.label}.`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
  });

  const recategorizeUncat = useMutation({
    mutationFn: () => api.recategorizeTransactions(true),
    onSuccess: (res) => {
      onStatus(
        `Categorized ${res.rulesMatched + res.aiCategorized} transaction(s) (${res.rulesMatched} via rules, ${res.aiCategorized} via Gemini; ${res.lowConfidenceCount} flagged for review).`
      );
      void invalidateFinancialData(queryClient);
    },
  });

  return (
    <section className="surface-panel rounded-xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Google Gemini AI</h3>
            <StatusBadge connected={connector?.status === 'connected'} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Powers Gmail Amazon receipt extraction (<code>gemini-3.5-flash-lite</code>), clean Flex
            category redesign (<code>gemini-4-hydrogen</code>), and automatic transaction
            categorization—always with <code>store: false</code> and local PII stripping.
          </p>
          {connector?.label && (
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Active: <strong className="text-[var(--text-primary)]">{connector.label}</strong>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connector?.status === 'connected' && (
            <>
              <button
                type="button"
                onClick={onOpenRedoModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Redo categories with Gemini
              </button>
              <button
                type="button"
                disabled={recategorizeUncat.isPending}
                onClick={() => {
                  onStatus('Running Gemini categorization on uncategorized transactions...');
                  recategorizeUncat.mutate();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${recategorizeUncat.isPending ? 'animate-spin' : ''}`}
                />
                {recategorizeUncat.isPending ? 'Categorizing...' : 'Categorize uncategorized'}
              </button>
            </>
          )}
          {connector?.connectionId && (
            <button
              type="button"
              onClick={() => onDisconnect(connector.connectionId!)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-rose-600"
              aria-label="Disconnect Gemini"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-[var(--border-subtle)] pt-4">
        <label className="min-w-[260px] flex-1 text-xs text-[var(--text-secondary)]">
          Gemini API Key (from Google AI Studio)
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIza..."
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>
        <button
          type="button"
          disabled={apiKey.trim().length < 10 || connect.isPending}
          onClick={() => connect.mutate()}
          className="rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          {connect.isPending ? 'Verifying...' : 'Test & connect Gemini'}
        </button>
      </div>
      {(connect.isError || recategorizeUncat.isError) && (
        <p className="mt-2 text-xs text-rose-600">
          {connect.error?.message || recategorizeUncat.error?.message}
        </p>
      )}
    </section>
  );
}
