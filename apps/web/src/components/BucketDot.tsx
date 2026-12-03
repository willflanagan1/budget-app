import type { FlexBucket } from '@budget/shared';

const DOT_COLOR: Record<FlexBucket, string> = {
  flex: 'bg-[#0f6e5c] dark:bg-[#10b981]',
  fixed: 'bg-slate-500 dark:bg-slate-400',
  savings: 'bg-teal-600 dark:bg-teal-400',
  income: 'bg-emerald-600 dark:bg-emerald-400',
  transfer: 'bg-slate-300 dark:bg-slate-600',
};

export function BucketDot({ bucket }: { bucket?: FlexBucket | null }) {
  if (!bucket) return <span className="inline-block h-1.5 w-1.5 rounded-full bg-rose-500" />;
  return <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLOR[bucket]}`} />;
}
