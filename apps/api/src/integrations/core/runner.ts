import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { isAmazonPayee, isoDayDiffAbs, toBudgetMonth } from '@budget/shared';
import { db } from '../../db/client.js';
import {
  accounts,
  categories,
  categoryRules,
  connections,
  transactions,
} from '../../db/schema.js';
import { decryptCredentials } from '../../lib/crypto.js';
import { withSyncRun } from './connectionStore.js';
import { enrichNewTransactions, matchCategoryRule } from './enrichment.js';
import { connectorRegistry } from './registry.js';
import type { ExternalTransaction } from './types.js';

export interface RunSyncResult {
  syncRunId: string;
  itemsSynced: number;
  accountsSynced: number;
  categoriesSynced: number;
  transactionsSynced: number;
  newTransactionsInserted: number;
  duplicatesSkipped: number;
  autoCategorized: number;
  receiptsMatched: number;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'inc',
  'llc',
  'com',
  'pos',
  'debit',
  'card',
  'purchase',
  'payment',
  'online',
  'store',
]);

function meaningfulTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
  );
}

/**
 * Pure cross-connector duplicate detector (unit-tested):
 * Prevents duplicate rows when overlapping bank/CSV sources cover the same dates.
 * Only compares against transactions belonging to a DIFFERENT connectionId so legitimate
 * identical charges on the same day within one bank feed are never dropped.
 */
export function isCrossConnectorDuplicate(
  incoming: Pick<
    ExternalTransaction,
    'amountCents' | 'postedDate' | 'transactionDate' | 'rawPayee' | 'cleanPayee'
  >,
  existing: {
    connectionId: string | null;
    amountCents: number;
    postedDate: string;
    transactionDate: string;
    rawPayee: string;
    cleanPayee: string;
  },
  incomingConnectionId: string
): boolean {
  if (existing.connectionId === incomingConnectionId) return false;
  if (existing.amountCents !== incoming.amountCents) return false;

  const postedDelta = isoDayDiffAbs(existing.postedDate, incoming.postedDate);
  const txDelta = isoDayDiffAbs(existing.transactionDate, incoming.transactionDate);
  if (Math.min(postedDelta, txDelta) > 3) return false;

  const incText = `${incoming.rawPayee} ${incoming.cleanPayee}`;
  const extText = `${existing.rawPayee} ${existing.cleanPayee}`;

  if (isAmazonPayee(incText) && isAmazonPayee(extText)) return true;

  const incTokens = meaningfulTokens(incText);
  const extTokens = meaningfulTokens(extText);
  for (const tok of incTokens) {
    if (extTokens.has(tok)) return true;
  }

  // Exact same date and non-round cent amount (e.g. -$47.82) is virtually guaranteed same charge
  if (Math.min(postedDelta, txDelta) <= 1 && Math.abs(incoming.amountCents) % 100 !== 0) {
    return true;
  }

  return false;
}

export async function runConnectionSync(
  connectionId: string,
  options?: { skipEnrichment?: boolean }
): Promise<RunSyncResult> {
  const [conn] = await db.select().from(connections).where(eq(connections.id, connectionId));
  if (!conn) {
    throw new Error(`Connection "${connectionId}" not found`);
  }

  const connector = connectorRegistry.getBankSyncConnector(conn.connectorId);

  const { runId, result } = await withSyncRun(
    { connectionId: conn.id, connectorId: conn.connectorId },
    async () => {
      const credentials = decryptCredentials(conn.encryptedCredentials);
      const config = JSON.parse(conn.configJson || '{}') as Record<string, unknown>;

      const payload = await connector.sync({
        connectionId: conn.id,
        credentials,
        config,
        cursor: conn.syncCursor,
      });

      const nowIso = new Date().toISOString();

      // 1. Upsert accounts
      const accountIdByExternal = new Map<string, string>();
      const existingAccounts = await db
        .select()
        .from(accounts)
        .where(eq(accounts.connectionId, conn.id));

      for (const acc of existingAccounts) {
        if (acc.externalId) accountIdByExternal.set(acc.externalId, acc.id);
      }

      for (const extAcc of payload.accounts) {
        const existingId = accountIdByExternal.get(extAcc.externalId);
        if (existingId) {
          await db
            .update(accounts)
            .set({
              name: extAcc.name,
              type: extAcc.type,
              balanceCents: extAcc.balanceCents,
              isClosed: extAcc.isClosed,
              updatedAt: nowIso,
            })
            .where(eq(accounts.id, existingId));
        } else {
          const id = randomUUID();
          await db.insert(accounts).values({
            id,
            connectionId: conn.id,
            externalId: extAcc.externalId,
            name: extAcc.name,
            type: extAcc.type,
            balanceCents: extAcc.balanceCents,
            isClosed: extAcc.isClosed,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          accountIdByExternal.set(extAcc.externalId, id);
        }
      }

      // 2. Upsert upstream categories only when explicitly enabled for this connector
      const useUpstreamCategories = config.useUpstreamCategories === true;
      const categoryIdByExternal = new Map<string, string>();
      if (useUpstreamCategories && payload.categories.length > 0) {
        const existingCategories = await db.select().from(categories);
        for (const cat of existingCategories) {
          if (cat.externalId) categoryIdByExternal.set(cat.externalId, cat.id);
        }

        for (const extCat of payload.categories) {
          const existingId = categoryIdByExternal.get(extCat.externalId);
          if (existingId) {
            await db
              .update(categories)
              .set({
                name: extCat.name,
                groupName: extCat.groupName,
                updatedAt: nowIso,
              })
              .where(eq(categories.id, existingId));
          } else {
            const id = randomUUID();
            await db.insert(categories).values({
              id,
              name: extCat.name,
              groupName: extCat.groupName,
              bucket: extCat.suggestedBucket,
              isWatchlist: false,
              monthlyTargetCents: null,
              externalId: extCat.externalId,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            categoryIdByExternal.set(extCat.externalId, id);
          }
        }
      }

      // 3. Preload rules + all transactions once (eliminates N+1 per-row queries!)
      const [rules, allTxs] = await Promise.all([
        db.select().from(categoryRules),
        db.select().from(transactions),
      ]);

      const sameConnByExternal = new Map(
        allTxs
          .filter((t) => t.connectionId === conn.id && t.externalId)
          .map((t) => [t.externalId!, t])
      );
      const otherConnectorPool = allTxs.filter((t) => t.connectionId !== conn.id);
      const consumedOtherTxIds = new Set<string>();

      let txCount = 0;
      let newInserted = 0;
      let duplicatesSkipped = 0;

      for (const extTx of payload.transactions) {
        const accountId = accountIdByExternal.get(extTx.accountExternalId);
        if (!accountId) continue;

        const existing = sameConnByExternal.get(extTx.externalId);

        if (extTx.isDeleted) {
          if (existing) {
            await db.delete(transactions).where(eq(transactions.id, existing.id));
            sameConnByExternal.delete(extTx.externalId);
          }
          continue;
        }

        const matchedRule = matchCategoryRule(rules, extTx.rawPayee, extTx.cleanPayee);
        const upstreamCategoryId =
          useUpstreamCategories && extTx.categoryExternalId
            ? categoryIdByExternal.get(extTx.categoryExternalId) ?? null
            : null;

        if (existing) {
          const preservedTransactionDate =
            extTx.transactionDate < existing.transactionDate
              ? extTx.transactionDate
              : existing.transactionDate;

          const nextBudgetMonth = existing.budgetMonthLocked
            ? existing.budgetMonth
            : toBudgetMonth(preservedTransactionDate);

          const keepExistingCategory =
            existing.categorySource === 'user' ||
            existing.categorySource === 'ai' ||
            !useUpstreamCategories;
          const nextCategoryId = keepExistingCategory
            ? existing.categoryId
            : matchedRule?.categoryId ?? upstreamCategoryId ?? existing.categoryId;
          const nextCategorySource = keepExistingCategory
            ? existing.categorySource
            : matchedRule
              ? 'rule'
              : upstreamCategoryId
                ? 'imported'
                : existing.categorySource;

          await db
            .update(transactions)
            .set({
              accountId,
              postedDate: extTx.postedDate,
              transactionDate: preservedTransactionDate,
              budgetMonth: nextBudgetMonth,
              amountCents: extTx.amountCents,
              rawPayee: extTx.rawPayee,
              cleanPayee:
                existing.categorySource === 'user' || existing.categorySource === 'ai'
                  ? existing.cleanPayee
                  : matchedRule?.cleanPayeeOverride ?? extTx.cleanPayee,
              memo: existing.memo ?? extTx.memo,
              categoryId: nextCategoryId,
              categorySource: nextCategorySource,
              isPending: extTx.isPending,
              isTransfer: existing.isTransfer || extTx.isTransfer,
              updatedAt: nowIso,
            })
            .where(eq(transactions.id, existing.id));
          txCount += 1;
        } else {
          const dup = otherConnectorPool.find(
            (other) =>
              !consumedOtherTxIds.has(other.id) &&
              isCrossConnectorDuplicate(extTx, other, conn.id)
          );
          if (dup) {
            consumedOtherTxIds.add(dup.id);
            duplicatesSkipped += 1;
            continue;
          }

          const categoryId = matchedRule?.categoryId ?? upstreamCategoryId;
          const categorySource = matchedRule
            ? 'rule'
            : upstreamCategoryId
              ? 'imported'
              : 'uncategorized';

          const id = randomUUID();
          await db.insert(transactions).values({
            id,
            connectionId: conn.id,
            accountId,
            externalId: extTx.externalId,
            postedDate: extTx.postedDate,
            transactionDate: extTx.transactionDate,
            budgetMonth: toBudgetMonth(extTx.transactionDate),
            budgetMonthLocked: false,
            amountCents: extTx.amountCents,
            rawPayee: extTx.rawPayee,
            cleanPayee: matchedRule?.cleanPayeeOverride ?? extTx.cleanPayee,
            memo: extTx.memo,
            categoryId,
            categorySource,
            aiConfidence: null,
            isPending: extTx.isPending,
            isTransfer: extTx.isTransfer,
            matchedReceiptId: null,
            parentTransactionId: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          });

          txCount += 1;
          newInserted += 1;
        }
      }

      // 4. Auto-enrich newly inserted transactions unless caller handles pipeline enrichment itself
      let receiptsMatched = 0;
      let autoCategorized = 0;
      if (newInserted > 0 && !options?.skipEnrichment) {
        const enriched = await enrichNewTransactions({
          autoCategorize: config.autoCategorize !== false,
        });
        receiptsMatched = enriched.receiptsMatched;
        autoCategorized = enriched.autoCategorized;
      }

      const itemsSynced = payload.accounts.length + payload.categories.length + txCount;
      return {
        itemsSynced,
        nextCursor: payload.nextCursor ?? conn.syncCursor,
        label:
          conn.connectorId === 'simplefin'
            ? `SimpleFIN · Connected (${payload.accounts.length} account(s))`
            : undefined,
        result: {
          itemsSynced,
          accountsSynced: payload.accounts.length,
          categoriesSynced: payload.categories.length,
          transactionsSynced: txCount,
          newTransactionsInserted: newInserted,
          duplicatesSkipped,
          autoCategorized,
          receiptsMatched,
        },
      };
    }
  );

  return { syncRunId: runId, ...result };
}
