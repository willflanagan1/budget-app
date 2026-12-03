import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  List,
  LogOut,
  Moon,
  Plug,
  Sun,
  Wallet,
} from 'lucide-react';
import {
  formatBudgetMonthLabel,
  getCurrentBudgetMonth,
  shiftBudgetMonth,
  type FlexBucket,
} from '@budget/shared';
import { api } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';
import { useTheme } from '@/lib/theme';
import { LoginScreen } from '@/components/LoginScreen';
import { BudgetView } from '@/features/budget/BudgetView';
import { TransactionsView } from '@/features/transactions/TransactionsView';
import { InsightsView } from '@/features/insights/InsightsView';
import { ConnectionsView } from '@/features/connections/ConnectionsView';

type TabId = 'budget' | 'transactions' | 'insights' | 'connections';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Wallet }> = [
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'transactions', label: 'Transactions', icon: List },
  { id: 'insights', label: 'Insights', icon: BarChart3 },
  { id: 'connections', label: 'Connections', icon: Plug },
];

export function App() {
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();
  const [authError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('auth_error');
    if (err) {
      window.history.replaceState({}, '', window.location.pathname);
      return err;
    }
    return null;
  });

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'connections' || tab === 'transactions' || tab === 'insights') return tab;
    return 'budget';
  });

  const [connectionNotice, setConnectionNotice] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('gmail') === 'connected') {
      window.history.replaceState({}, '', window.location.pathname);
      return 'Gmail authorized (read-only). Click "Sync & match receipts" to pull your Amazon orders!';
    }
    const err = params.get('gmail_error');
    if (err) {
      window.history.replaceState({}, '', window.location.pathname);
      return `Gmail authorization did not complete: ${err}`;
    }
    return null;
  });

  const [budgetMonth, setBudgetMonth] = useState<string>(getCurrentBudgetMonth());
  const [txInitialFilter, setTxInitialFilter] = useState<{
    bucket?: FlexBucket | 'uncategorized';
    categoryId?: string;
    search?: string;
    allMonths?: boolean;
  } | null>(null);

  const { data: auth, isLoading: authLoading } = useQuery({
    queryKey: queryKeys.auth,
    queryFn: () => api.getAuthSession(),
    retry: false,
  });

  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      queryClient.clear();
      void queryClient.invalidateQueries({ queryKey: queryKeys.auth });
    },
  });

  const isAuthenticated = Boolean(auth?.authenticated);

  const { data: catData } = useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => api.getCategories(),
    enabled: isAuthenticated,
  });

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading Ledger...
      </div>
    );
  }

  if (auth?.authRequired && !auth.authenticated) {
    return <LoginScreen errorCode={authError} />;
  }

  const categories = catData?.categories ?? [];

  const handleFilterTransactions = (filter: {
    bucket?: FlexBucket | 'uncategorized';
    categoryId?: string;
    search?: string;
    allMonths?: boolean;
  }) => {
    setTxInitialFilter(filter);
    setActiveTab('transactions');
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Grounded Cool Slate Desktop Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-sidebar)] md:flex">
        <div className="flex h-14 items-center gap-2 border-b border-[var(--border)] px-5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" />
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Ledger
          </span>
          <span className="ml-auto rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]">
            Flex
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/70 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4 stroke-[1.75]" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[var(--border)] px-4 py-3">
          {auth?.authRequired && auth.email && (
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] text-[var(--text-muted)]" title={auth.email}>
                {auth.email}
              </span>
              <button
                type="button"
                onClick={() => logoutMutation.mutate()}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                title="Sign out"
              >
                <LogOut className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-[var(--text-muted)]">
              {theme === 'light' ? 'Light · Slate' : 'Dark · Slate'}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              aria-label="Toggle color theme"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="h-3 w-3" /> Dark
                </>
              ) : (
                <>
                  <Sun className="h-3 w-3" /> Light
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-header)] px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-sm bg-[var(--accent)] md:hidden" />
            <h1 className="text-sm font-semibold text-[var(--text-primary)]">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {activeTab !== 'connections' && (
              <div className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => setBudgetMonth((m) => shiftBudgetMonth(m, -1))}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="num min-w-[116px] text-center text-xs font-medium text-[var(--text-primary)]">
                  {formatBudgetMonthLabel(budgetMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setBudgetMonth((m) => shiftBudgetMonth(m, 1))}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:hidden"
              aria-label="Toggle color theme"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
          {activeTab === 'budget' && (
            <BudgetView
              budgetMonth={budgetMonth}
              categories={categories}
              onNavigateConnections={() => setActiveTab('connections')}
              onFilterTransactions={handleFilterTransactions}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              key={`${txInitialFilter?.bucket ?? ''}:${txInitialFilter?.categoryId ?? ''}:${txInitialFilter?.search ?? ''}:${txInitialFilter?.allMonths ? '1' : '0'}`}
              budgetMonth={budgetMonth}
              categories={categories}
              initialFilter={txInitialFilter}
              onClearInitialFilter={() => setTxInitialFilter(null)}
            />
          )}

          {activeTab === 'insights' && (
            <InsightsView budgetMonth={budgetMonth} onDrillDown={handleFilterTransactions} />
          )}

          {activeTab === 'connections' && (
            <ConnectionsView
              initialNotice={connectionNotice}
              onClearNotice={() => setConnectionNotice(null)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-[var(--border)] bg-[var(--bg-surface)] md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium ${
                active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4 stroke-[1.75]" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
