import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { ProposedCategory } from '@budget/shared';
import { db } from '../db/client.js';
import {
  categories,
  categoryRules,
  receipts,
  transactions,
} from '../db/schema.js';
import { matchCategoryRule } from '../integrations/core/enrichment.js';
import {
  categorizeBatchWithAi,
  proposeCleanCategoriesWithAi,
  type CategorizationCandidate,
} from './aiService.js';
import { getAllCategories } from './budgetService.js';

function normalizeCategoryKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Aggregates real historical merchant + matched-receipt spending deterministically in SQL/TS
 * and asks Gemini Reasoning (gemini-4-hydrogen) to propose a clean 12–18 category Flex taxonomy.
 */
export async function proposeCleanTaxonomy(): Promise<{
  proposed: ProposedCategory[];
  analyzedTransactions: number;
}> {
  const [txRows, receiptRows] = await Promise.all([
    db.select().from(transactions),
    db.select().from(receipts),
  ]);

  const receiptById = new Map(receiptRows.map((r) => [r.id, r]));
  const merchantTotals = new Map<
    string,
    { totalOutflowCents: number; totalInflowCents: number; count: number; samples: string[] }
  >();

  for (const tx of txRows) {
    if (tx.isTransfer) continue;
    const key = (tx.cleanPayee || tx.rawPayee).trim();
    const rec = tx.matchedReceiptId ? receiptById.get(tx.matchedReceiptId) : undefined;
    const entry = merchantTotals.get(key) ?? {
      totalOutflowCents: 0,
      totalInflowCents: 0,
      count: 0,
      samples: [],
    };
    if (tx.amountCents < 0) entry.totalOutflowCents += -tx.amountCents;
    else entry.totalInflowCents += tx.amountCents;
    entry.count += 1;
    if (rec?.summary && entry.samples.length < 3) {
      entry.samples.push(rec.summary);
    }
    merchantTotals.set(key, entry);
  }

  const topMerchants = Array.from(merchantTotals.entries())
    .sort(
      (a, b) =>
        b[1].totalOutflowCents + b[1].totalInflowCents - (a[1].totalOutflowCents + a[1].totalInflowCents)
    )
    .slice(0, 80);

  const distinctMonths = new Set(txRows.map((t) => t.budgetMonth)).size || 1;

  const summaryLines = [
    `Data spans ${distinctMonths} month(s) and ${txRows.length} transactions.`,
    'Top merchants & matched items:',
    ...topMerchants.map(([name, s]) => {
      const flow =
        s.totalOutflowCents > 0
          ? `outflow $${(s.totalOutflowCents / 100).toFixed(0)}`
          : `inflow $${(s.totalInflowCents / 100).toFixed(0)}`;
      const itemsNote = s.samples.length > 0 ? ` | matched items: ${s.samples.join('; ')}` : '';
      return `- ${name}: ${s.count}x, ${flow}${itemsNote}`;
    }),
  ].join('\n');

  const proposed = await proposeCleanCategoriesWithAi(summaryLines);
  return { proposed, analyzedTransactions: txRows.length };
}

/**
 * Replaces existing categories with the user's approved Flex-native taxonomy.
 */
export async function applyCleanTaxonomy(approved: ProposedCategory[]): Promise<{
  categoriesCreated: number;
}> {
  const nowIso = new Date().toISOString();

  await db.update(transactions).set({
    categoryId: null,
    categorySource: 'uncategorized',
    aiConfidence: null,
    updatedAt: nowIso,
  });
  await db.delete(categoryRules);
  await db.delete(categories);

  for (const cat of approved) {
    await db.insert(categories).values({
      id: randomUUID(),
      name: cat.name.trim(),
      groupName: cat.groupName.trim(),
      bucket: cat.bucket,
      isWatchlist: cat.isWatchlist,
      monthlyTargetCents: cat.monthlyTargetCents,
      externalId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return { categoriesCreated: approved.length };
}

/**
 * Runs deterministic rules first, then Gemini Flash (gemini-3.5-flash-lite) in parallel batches
 * (newest transactions first) to categorize transactions using payee + memo + matched Gmail receipt items.
 */
export async function runAiRecategorization(options?: {
  onlyUncategorized?: boolean;
  limit?: number;
}): Promise<{
  rulesMatched: number;
  aiCategorized: number;
  lowConfidenceCount: number;
  remainingUncategorized: number;
}> {
  const [allCategories, allRules, allTxs, allReceipts] = await Promise.all([
    getAllCategories(),
    db.select().from(categoryRules),
    db.select().from(transactions),
    db.select().from(receipts),
  ]);

  if (allCategories.length === 0) {
    throw new Error('No categories available. Create or apply categories first.');
  }

  const categoryByNormalized = new Map(
    allCategories.map((c) => [normalizeCategoryKey(c.name), c])
  );
  const receiptById = new Map(allReceipts.map((r) => [r.id, r]));
  const nowIso = new Date().toISOString();

  const eligible = allTxs
    .filter((tx) => {
      if (tx.isTransfer) return false;
      if (options?.onlyUncategorized) {
        return !tx.categoryId || tx.categorySource === 'uncategorized';
      }
      return tx.categorySource !== 'user';
    })
    // Prioritize newest transactions first so current & recent months finish immediately
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  let rulesMatched = 0;
  const aiQueue: CategorizationCandidate[] = [];

  for (const tx of eligible) {
    const matchedRule = matchCategoryRule(allRules, tx.rawPayee, tx.cleanPayee);

    if (matchedRule) {
      await db
        .update(transactions)
        .set({
          categoryId: matchedRule.categoryId,
          cleanPayee: matchedRule.cleanPayeeOverride ?? tx.cleanPayee,
          categorySource: 'rule',
          aiConfidence: null,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, tx.id));
      rulesMatched += 1;
    } else {
      const rec = tx.matchedReceiptId ? receiptById.get(tx.matchedReceiptId) : undefined;
      aiQueue.push({
        id: tx.id,
        date: tx.transactionDate,
        amountCents: tx.amountCents,
        rawPayee: tx.rawPayee,
        cleanPayee: tx.cleanPayee,
        memo: tx.memo,
        receiptSummary: rec?.summary ?? null,
      });
    }
  }

  const maxToProcess = options?.limit ?? 2000;
  const toProcess = aiQueue.slice(0, maxToProcess);
  const BATCH_SIZE = 35;
  const CONCURRENCY = 4;

  const batches: CategorizationCandidate[][] = [];
  for (let i = 0; i < toProcess.length; i += BATCH_SIZE) {
    batches.push(toProcess.slice(i, i + BATCH_SIZE));
  }

  let aiCategorized = 0;
  let lowConfidenceCount = 0;

  for (let i = 0; i < batches.length; i += CONCURRENCY) {
    const wave = batches.slice(i, i + CONCURRENCY);
    const waveResults = await Promise.all(
      wave.map(async (batch) => {
        try {
          return await categorizeBatchWithAi(batch, allCategories);
        } catch (err) {
          console.error('[ai-recategorize] batch error:', err);
          return [];
        }
      })
    );

    for (const assignments of waveResults) {
      for (const a of assignments) {
        const key = normalizeCategoryKey(a.categoryName);
        const cat =
          categoryByNormalized.get(key) ??
          allCategories.find(
            (c) =>
              normalizeCategoryKey(c.name).includes(key) ||
              key.includes(normalizeCategoryKey(c.name))
          );

        if (!cat) continue;

        await db
          .update(transactions)
          .set({
            categoryId: cat.id,
            cleanPayee: a.cleanPayee.trim() || undefined,
            categorySource: 'ai',
            aiConfidence: a.confidence,
            updatedAt: nowIso,
          })
          .where(eq(transactions.id, a.transactionId));

        aiCategorized += 1;
        if (a.confidence < 0.75) lowConfidenceCount += 1;
      }
    }
  }

  const remainingUncategorized = Math.max(aiQueue.length - aiCategorized, 0);
  return { rulesMatched, aiCategorized, lowConfidenceCount, remainingUncategorized };
}
