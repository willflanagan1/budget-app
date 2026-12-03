import type { QueryClient } from '@tanstack/react-query';

export const queryKeys = {
  auth: ['auth'] as const,
  categories: ['categories'] as const,
  accounts: ['accounts'] as const,
  connections: ['connections'] as const,
  budget: (month?: string) => (month ? (['budget', month] as const) : (['budget'] as const)),
  transactions: (params?: {
    month?: string;
    bucket?: string;
    categoryId?: string;
    search?: string;
  }) =>
    params
      ? (['transactions', params.month, params.bucket, params.categoryId, params.search] as const)
      : (['transactions'] as const),
  receipt: (id?: string | null) => ['receipt', id] as const,
  trends: (month?: string) => (month ? (['trends', month] as const) : (['trends'] as const)),
  insightsOverview: (month?: string) =>
    month ? (['insights-overview', month] as const) : (['insights-overview'] as const),
};

/**
 * Invalidates all financial ledger, budget, category, and trend caches after a mutation or sync.
 */
export function invalidateFinancialData(queryClient: QueryClient): Promise<void[]> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.budget() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
    queryClient.invalidateQueries({ queryKey: queryKeys.trends() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.insightsOverview() }),
  ]);
}
