import {
  getTodayIsoDate,
  type Account,
  AiBriefing,
  AskMoneyResponse,
  AuthSessionInfo,
  AutoSyncStatus,
  BudgetMonthConfig,
  Category,
  CategoryMonthlyTrend,
  ConnectorInfo,
  CreateCategoryInput,
  FlexMonthSummary,
  InsightsOverview,
  ProposedCategory,
  ReceiptDetail,
  SplitTransactionInput,
  SyncPipelineRunSummary,
  SyncRunRecord,
  Transaction,
  UpdateCategoryInput,
  UpdateTransactionInput,
} from '@budget/shared';

const API_BASE = import.meta.env.VITE_API_BASE || '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message =
      typeof body?.error === 'string'
        ? body.error
        : typeof body?.message === 'string'
          ? body.message
          : `Request failed (${res.status})`;
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getAuthSession() {
    return request<AuthSessionInfo>('/api/auth/me');
  },

  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getBudgetMonth(month: string) {
    const today = getTodayIsoDate();
    return request<FlexMonthSummary>(`/api/budget/${month}?today=${today}`);
  },

  updateBudgetMonth(month: string, config: Omit<BudgetMonthConfig, 'budgetMonth'>) {
    const today = getTodayIsoDate();
    return request<FlexMonthSummary>(`/api/budget/${month}?today=${today}`, {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  },

  getTransactions(params?: {
    month?: string;
    bucket?: string;
    categoryId?: string;
    search?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.month) qs.set('month', params.month);
    if (params?.bucket && params.bucket !== 'all') qs.set('bucket', params.bucket);
    if (params?.categoryId) qs.set('categoryId', params.categoryId);
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ transactions: Transaction[] }>(`/api/transactions${suffix}`);
  },

  updateTransaction(id: string, input: UpdateTransactionInput) {
    return request<{ transaction: Transaction }>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  splitTransaction(id: string, input: SplitTransactionInput) {
    return request<{ ok: boolean }>(`/api/transactions/${id}/split`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  getReceipt(id: string) {
    return request<{ receipt: ReceiptDetail }>(`/api/receipts/${id}`);
  },

  getCategories() {
    return request<{ categories: Category[] }>('/api/categories');
  },

  getAccounts() {
    return request<{ accounts: Account[] }>('/api/accounts');
  },

  createCategory(input: CreateCategoryInput) {
    return request<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateCategory(id: string, input: UpdateCategoryInput) {
    return request<{ category: Category }>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },

  deleteCategory(id: string) {
    return request<{ ok: boolean }>(`/api/categories/${id}`, {
      method: 'DELETE',
    });
  },

  getTrends(month: string, months = 3) {
    return request<{ months: string[]; trends: CategoryMonthlyTrend[] }>(
      `/api/insights/trends?month=${encodeURIComponent(month)}&months=${months}`
    );
  },

  getInsightsOverview(month: string) {
    return request<InsightsOverview>(
      `/api/insights/overview?month=${encodeURIComponent(month)}`
    );
  },

  generateBriefing(month: string) {
    return request<{ briefing: AiBriefing }>('/api/insights/briefing', {
      method: 'POST',
      body: JSON.stringify({ month }),
    });
  },

  askMoney(question: string) {
    return request<AskMoneyResponse>('/api/insights/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },

  getConnections() {
    return request<{
      connectors: ConnectorInfo[];
      syncRuns: SyncRunRecord[];
      autoSync: AutoSyncStatus;
    }>('/api/connections');
  },

  syncAll() {
    return request<SyncPipelineRunSummary>('/api/sync/all', { method: 'POST' });
  },

  updateConnectionConfig(connectionId: string, patch: Record<string, unknown>) {
    return request<{ ok: boolean; config: Record<string, unknown> }>(
      `/api/connections/${connectionId}/config`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  connectSimpleFin(input: {
    setupTokenOrAccessUrl: string;
    sinceDate?: string;
    autoCategorize?: boolean;
  }) {
    return request<{
      connectionId: string;
      health: { ok: boolean; message?: string };
      syncResult: {
        accountsSynced: number;
        newTransactionsInserted: number;
        duplicatesSkipped: number;
        autoCategorized: number;
        receiptsMatched: number;
      };
    }>('/api/connections/simplefin', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  importAppleCardCsv(input: { csvText: string; fileName?: string }) {
    return request<{
      connectionId: string;
      rowsParsed: number;
      newTransactionsInserted: number;
      duplicatesSkipped: number;
      skippedRows: number;
      receiptsMatched: number;
      autoCategorized: number;
    }>('/api/connections/apple-card/import', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  connectGemini(input: { apiKey: string; fastModel?: string; reasoningModel?: string }) {
    return request<{ connectionId: string; label: string }>('/api/connections/gemini', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  startGmailOAuth(input: { clientId: string; clientSecret: string; query?: string }) {
    return request<{ authUrl: string; redirectUri: string }>('/api/connections/gmail/oauth/start', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  syncConnection(connectionId: string, full?: boolean) {
    const qs = full ? '?full=true' : '';
    return request<Record<string, number>>(`/api/connections/${connectionId}/sync${qs}`, {
      method: 'POST',
    });
  },

  disconnect(connectionId: string) {
    return request<{ ok: boolean }>(`/api/connections/${connectionId}`, {
      method: 'DELETE',
    });
  },

  proposeCleanCategories() {
    return request<{ proposed: ProposedCategory[]; analyzedTransactions: number }>(
      '/api/ai/categories/propose',
      { method: 'POST' }
    );
  },

  applyCleanCategories(categories: ProposedCategory[]) {
    return request<{ categoriesCreated: number }>('/api/ai/categories/apply', {
      method: 'POST',
      body: JSON.stringify({ categories }),
    });
  },

  recategorizeTransactions(onlyUncategorized = false) {
    return request<{
      rulesMatched: number;
      aiCategorized: number;
      lowConfidenceCount: number;
    }>('/api/ai/recategorize', {
      method: 'POST',
      body: JSON.stringify({ onlyUncategorized }),
    });
  },

  async restoreDatabase(file: File): Promise<{ ok: boolean; bytes: number; restarting: boolean }> {
    const buf = await file.arrayBuffer();
    const res = await fetch(`${API_BASE}/api/admin/restore-db`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buf,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(
        typeof body?.error === 'string' ? body.error : `Restore failed (${res.status})`
      );
    }
    return res.json() as Promise<{ ok: boolean; bytes: number; restarting: boolean }>;
  },
};
