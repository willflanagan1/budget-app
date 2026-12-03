import type { FlexBucket } from './schemas.js';

export const BUCKET_ORDER: Record<FlexBucket, number> = {
  flex: 0,
  fixed: 1,
  savings: 2,
  income: 3,
  transfer: 4,
};

export const BUCKET_LABELS: Record<FlexBucket, string> = {
  fixed: 'Fixed',
  flex: 'Flex',
  income: 'Income',
  savings: 'Savings',
  transfer: 'Transfer',
};

export const BUCKET_DEFAULT_GROUP: Record<FlexBucket, string> = {
  fixed: 'Fixed Bills',
  flex: 'Flex Everyday',
  income: 'Income',
  savings: 'Savings',
  transfer: 'Transfers',
};

/** Buckets sorted alphabetically by display label (for dropdown filters). */
export const FLEX_BUCKETS_AZ: readonly FlexBucket[] = [
  'fixed',
  'flex',
  'income',
  'savings',
  'transfer',
] as const;

/**
 * Single source of truth for resolving a transaction's effective FlexBucket
 * when it has no assigned category.
 */
export function resolveTransactionBucket(
  categoryBucket: FlexBucket | null | undefined,
  amountCents: number
): FlexBucket {
  return categoryBucket ?? (amountCents > 0 ? 'income' : 'flex');
}
