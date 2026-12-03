import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function Panel({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="surface-panel overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-5 py-3">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatusBadge({
  connected,
  connectedLabel = 'Connected',
  disconnectedLabel = 'Not connected',
}: {
  connected: boolean;
  connectedLabel?: string;
  disconnectedLabel?: string;
}) {
  if (connected) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
        <CheckCircle2 className="h-3 w-3" /> {connectedLabel}
      </span>
    );
  }
  return (
    <span className="rounded border border-[var(--border)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
      {disconnectedLabel}
    </span>
  );
}

export function AlertBanner({
  message,
  onDismiss,
}: {
  message: string;
  onDismiss: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-xs font-medium text-[var(--accent-text)]">
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 opacity-70 hover:opacity-100"
      >
        Dismiss
      </button>
    </div>
  );
}
