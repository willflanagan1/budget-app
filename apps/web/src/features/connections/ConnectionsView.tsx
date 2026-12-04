import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { invalidateFinancialData, queryKeys } from '@/lib/queryKeys';
import { CategoryRedoModal } from '@/components/CategoryRedoModal';
import { AlertBanner } from '@/components/ui/Panel';
import { AppleCardImportCard } from './AppleCardImportCard';
import { AutoSyncCard } from './AutoSyncCard';
import { DatabaseBackupCard } from './DatabaseBackupCard';
import { GeminiCard } from './GeminiCard';
import { GmailReceiptsCard } from './GmailReceiptsCard';
import { SimpleFinCard } from './SimpleFinCard';
import { SyncAuditLog } from './SyncAuditLog';

interface Props {
  initialNotice?: string | null;
  onClearNotice?: () => void;
}

export function ConnectionsView({ initialNotice, onClearNotice }: Props) {
  const queryClient = useQueryClient();
  const [redoModalOpen, setRedoModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(initialNotice ?? null);

  useEffect(() => {
    if (initialNotice) setStatusMessage(initialNotice);
  }, [initialNotice]);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.connections,
    queryFn: () => api.getConnections(),
  });

  const { data: accountsData } = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => api.getAccounts(),
  });

  const syncAll = useMutation({
    mutationFn: () => api.syncAll(),
    onSuccess: (res) => {
      const parts = [
        `${res.newTransactionsInserted} new tx`,
        `${res.receiptsMatched} receipts matched`,
        `${res.autoCategorized} categorized`,
      ];
      if (res.errors.length > 0) {
        parts.push(`${res.errors.length} error(s): ${res.errors.join('; ')}`);
      }
      setStatusMessage(`Full sync complete: ${parts.join(' · ')}.`);
      void invalidateFinancialData(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
    onError: (err: Error) => {
      setStatusMessage(`Sync failed: ${err.message}`);
    },
  });

  const syncNow = useMutation({
    mutationFn: ({ connectionId, full }: { connectionId: string; full?: boolean }) =>
      api.syncConnection(connectionId, full),
    onSuccess: (res) => {
      if (typeof res.receiptsParsed === 'number') {
        setStatusMessage(
          `Gmail sync complete: ${res.messagesFetched} email(s) scanned, ${res.receiptsParsed} new receipt(s) parsed, ${res.transactionsMatched} transaction(s) matched.`
        );
      } else {
        const extra: string[] = [];
        if (res.duplicatesSkipped) extra.push(`${res.duplicatesSkipped} duplicates skipped`);
        if (res.autoCategorized) extra.push(`${res.autoCategorized} auto-categorized`);
        const suffix = extra.length ? ` (${extra.join(', ')})` : '';
        setStatusMessage(
          `Sync complete: ${res.newTransactionsInserted ?? res.transactionsSynced ?? 0} new / ${res.transactionsSynced ?? 0} processed${suffix}.`
        );
      }
      void invalidateFinancialData(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
    onError: (err: Error) => {
      setStatusMessage(`Sync failed: ${err.message}`);
    },
  });

  const disconnect = useMutation({
    mutationFn: (connectionId: string) => api.disconnect(connectionId),
    onSuccess: () => {
      setStatusMessage('Connection removed.');
      void queryClient.invalidateQueries({ queryKey: queryKeys.connections });
    },
  });

  const connectors = data?.connectors ?? [];
  const simplefinConnector = connectors.find((c) => c.id === 'simplefin');
  const appleCardConnector = connectors.find((c) => c.id === 'apple_card_csv');
  const geminiConnector = connectors.find((c) => c.id === 'gemini');
  const gmailConnector = connectors.find((c) => c.id === 'gmail');

  const simplefinAccounts = (accountsData?.accounts ?? []).filter(
    (a) => simplefinConnector?.connectionId && a.connectionId === simplefinConnector.connectionId
  );

  return (
    <div className="space-y-6">
      {statusMessage && (
        <AlertBanner
          message={statusMessage}
          onDismiss={() => {
            setStatusMessage(null);
            onClearNotice?.();
          }}
        />
      )}

      <AutoSyncCard
        autoSync={data?.autoSync}
        isSyncingAll={syncAll.isPending}
        onSyncAll={() => syncAll.mutate()}
      />

      <SimpleFinCard
        connector={simplefinConnector}
        accounts={simplefinAccounts}
        isSyncing={syncNow.isPending}
        onSync={(connectionId, full) => syncNow.mutate({ connectionId, full })}
        onDisconnect={(connectionId) => disconnect.mutate(connectionId)}
        onStatus={setStatusMessage}
      />

      <AppleCardImportCard connector={appleCardConnector} onStatus={setStatusMessage} />

      <GeminiCard
        connector={geminiConnector}
        onOpenRedoModal={() => setRedoModalOpen(true)}
        onDisconnect={(connectionId) => disconnect.mutate(connectionId)}
        onStatus={setStatusMessage}
      />

      <GmailReceiptsCard
        connector={gmailConnector}
        isSyncing={syncNow.isPending}
        onSync={(connectionId) => syncNow.mutate({ connectionId })}
        onDisconnect={(connectionId) => disconnect.mutate(connectionId)}
      />

      {!isLoading && <SyncAuditLog syncRuns={data?.syncRuns ?? []} />}

      <DatabaseBackupCard onStatus={setStatusMessage} />

      <CategoryRedoModal open={redoModalOpen} onClose={() => setRedoModalOpen(false)} />
    </div>
  );
}
