import { reconcileStoredReceipts } from '../../services/receiptService.js';
import { runAiRecategorization } from '../../services/categoryRedoService.js';

export interface CategoryRuleRow {
  matchPattern: string;
  categoryId: string;
  cleanPayeeOverride: string | null;
}

/**
 * Deterministic merchant rule matcher shared by bank sync, CSV import, and AI recategorization.
 */
export function matchCategoryRule<T extends CategoryRuleRow>(
  rules: T[],
  rawPayee: string,
  cleanPayee: string
): T | undefined {
  const haystack = `${rawPayee} ${cleanPayee}`.toLowerCase();
  return rules.find((r) => haystack.includes(r.matchPattern.toLowerCase()));
}

/**
 * Runs non-fatal post-import enrichment on newly inserted transactions:
 * 1) Reconciles against stored Gmail receipts
 * 2) Runs deterministic rules + Gemini categorization on uncategorized rows
 */
export async function enrichNewTransactions(options?: {
  autoCategorize?: boolean;
}): Promise<{ receiptsMatched: number; autoCategorized: number }> {
  let receiptsMatched = 0;
  let autoCategorized = 0;

  try {
    receiptsMatched = await reconcileStoredReceipts();
  } catch (err) {
    console.warn('[enrichment] receipt reconcile skipped:', err instanceof Error ? err.message : err);
  }

  if (options?.autoCategorize !== false) {
    try {
      const aiRes = await runAiRecategorization({ onlyUncategorized: true });
      autoCategorized = aiRes.rulesMatched + aiRes.aiCategorized;
    } catch (err) {
      console.warn('[enrichment] auto-categorize skipped:', err instanceof Error ? err.message : err);
    }
  }

  return { receiptsMatched, autoCategorized };
}
