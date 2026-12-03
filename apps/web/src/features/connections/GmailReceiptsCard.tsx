import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ExternalLink, Mail, RefreshCw, Trash2 } from 'lucide-react';
import type { ConnectorInfo } from '@budget/shared';
import { api } from '@/lib/api';
import { StatusBadge } from '@/components/ui/Panel';

interface Props {
  connector?: ConnectorInfo;
  isSyncing: boolean;
  onSync: (connectionId: string) => void;
  onDisconnect: (connectionId: string) => void;
}

export function GmailReceiptsCard({ connector, isSyncing, onSync, onDisconnect }: Props) {
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [query, setQuery] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const startOAuth = useMutation({
    mutationFn: () =>
      api.startGmailOAuth({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim(),
        query: query.trim() || undefined,
      }),
    onSuccess: ({ authUrl }) => {
      window.location.href = authUrl;
    },
  });

  const redirectExample = `${window.location.origin}/api/connections/gmail/callback`;

  return (
    <section className="surface-panel rounded-xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Gmail Order Receipts (Amazon &amp; Online)
            </h3>
            <StatusBadge connected={connector?.status === 'connected'} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Uses least-privilege <code>gmail.readonly</code> OAuth to pull Amazon order/shipment
            emails, strip addresses locally, extract line items via Gemini, and match them onto your
            Amazon charges.
          </p>
          {connector?.label && (
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Account: <strong className="text-[var(--text-primary)]">{connector.label}</strong>
              {connector.lastSyncedAt && (
                <span className="ml-2 text-[var(--text-muted)]">
                  · Last synced {new Date(connector.lastSyncedAt).toLocaleString()}
                </span>
              )}
            </p>
          )}
        </div>

        {connector?.connectionId && connector.status === 'connected' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onSync(connector.connectionId!)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing receipts...' : 'Sync & match receipts'}
            </button>
            <button
              type="button"
              onClick={() => onDisconnect(connector.connectionId!)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-rose-600"
              aria-label="Disconnect Gmail"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="text-xs font-medium text-[var(--accent-text)] hover:underline"
        >
          {showGuide
            ? 'Hide Google OAuth setup steps'
            : 'How to get Google OAuth Client ID & Secret (2 min)'}
        </button>

        {showGuide && (
          <ol className="list-decimal space-y-1 rounded-lg border border-[var(--border)] bg-[var(--bg-surface-subtle)] p-3.5 pl-7 text-xs text-[var(--text-secondary)]">
            <li>
              Open Google Cloud Console → select your personal project → enable the{' '}
              <strong>Gmail API</strong>.
            </li>
            <li>
              Go to <strong>Google Auth Platform / OAuth Consent Screen</strong> → choose External
              (Testing) and add your Gmail address as a Test User.
            </li>
            <li>
              Create an <strong>OAuth Client ID</strong> (Application type:{' '}
              <strong>Web application</strong>).
            </li>
            <li>
              Add this Authorized Redirect URI:{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                {redirectExample}
              </code>
            </li>
          </ol>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-xs text-[var(--text-secondary)]">
            Google OAuth Client ID
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
          <label className="block text-xs text-[var(--text-secondary)]">
            Google OAuth Client Secret
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="GOCSPX-..."
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </label>
        </div>

        <label className="block text-xs text-[var(--text-secondary)]">
          Receipt search query (optional — defaults to Amazon orders &amp; returns in last 185 days)
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={String(connector?.config?.query ?? '')}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--bg-input)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          />
        </label>

        {startOAuth.isError && <p className="text-xs text-rose-600">{startOAuth.error.message}</p>}

        <button
          type="button"
          disabled={clientId.trim().length < 10 || clientSecret.trim().length < 6 || startOAuth.isPending}
          onClick={() => startOAuth.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {startOAuth.isPending ? 'Redirecting to Google...' : 'Authorize Gmail (Read-Only)'}
        </button>
      </div>
    </section>
  );
}
