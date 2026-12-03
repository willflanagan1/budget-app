import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { toBudgetMonth } from '@budget/shared';
import { db } from '../../db/client.js';
import { accounts, categoryRules, transactions } from '../../db/schema.js';
import { upsertConnection, withSyncRun } from '../core/connectionStore.js';
import { enrichNewTransactions, matchCategoryRule } from '../core/enrichment.js';
import { isCrossConnectorDuplicate } from '../core/runner.js';
import { parseAppleCardCsv } from './parser.js';

export interface AppleCardImportResult {
  connectionId: string;
  rowsParsed: number;
  newTransactionsInserted: number;
  duplicatesSkipped: number;
  skippedRows: number;
  receiptsMatched: number;
  autoCategorized: number;
}

export async function importAppleCardCsv(params: {
  csvText: string;
  fileName?: string;
}): Promise<AppleCardImportResult> {
  const parsed = parseAppleCardCsv(params.csvText);
  const nowIso = new Date().toISOString();

  const label = params.fileName
    ? `Apple Card · ${params.fileName}`
    : 'Apple Card (CSV Import)';

  const connectionId = await upsertConnection({
    connectorId: 'apple_card_csv',
    label,
    credentials: { mode: 'csv' },
    config: { lastFileName: params.fileName ?? null },
  });

  // Ensure Apple Card account exists
  let [account] = await db
    .select()
    .from(accounts)
    .where(
      and(eq(accounts.connectionId, connectionId), eq(accounts.externalId, 'applecard:primary'))
    );

  if (!account) {
    const accountId = randomUUID();
    await db.insert(accounts).values({
      id: accountId,
      connectionId,
      externalId: 'applecard:primary',
      name: 'Apple Card',
      type: 'creditCard',
      balanceCents: 0,
      isClosed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    const [createdAcc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
    account = createdAcc!;
  }

  const { result } = await withSyncRun(
    { connectionId, connectorId: 'apple_card_csv', updateConnectionOnError: false },
    async () => {
      const [rules, existingTxs] = await Promise.all([
        db.select().from(categoryRules),
        db.select().from(transactions),
      ]);

      const sameConnExternalIds = new Set(
        existingTxs
          .filter((t) => t.connectionId === connectionId && t.externalId)
          .map((t) => t.externalId!)
      );
      const otherConnectorPool = existingTxs.filter((t) => t.connectionId !== connectionId);
      const consumedOtherIds = new Set<string>();

      let newInserted = 0;
      let duplicatesSkipped = 0;

      for (const extTx of parsed.transactions) {
        if (sameConnExternalIds.has(extTx.externalId)) {
          duplicatesSkipped += 1;
          continue;
        }

        const crossDup = otherConnectorPool.find(
          (other) =>
            !consumedOtherIds.has(other.id) &&
            isCrossConnectorDuplicate(extTx, other, connectionId)
        );
        if (crossDup) {
          consumedOtherIds.add(crossDup.id);
          duplicatesSkipped += 1;
          continue;
        }

        const matchedRule = matchCategoryRule(rules, extTx.rawPayee, extTx.cleanPayee);

        await db.insert(transactions).values({
          id: randomUUID(),
          connectionId,
          accountId: account.id,
          externalId: extTx.externalId,
          postedDate: extTx.postedDate,
          transactionDate: extTx.transactionDate,
          budgetMonth: toBudgetMonth(extTx.transactionDate),
          budgetMonthLocked: false,
          amountCents: extTx.amountCents,
          rawPayee: extTx.rawPayee,
          cleanPayee: matchedRule?.cleanPayeeOverride ?? extTx.cleanPayee,
          memo: extTx.memo,
          categoryId: matchedRule?.categoryId ?? null,
          categorySource: matchedRule ? 'rule' : 'uncategorized',
          aiConfidence: null,
          isPending: false,
          isTransfer: extTx.isTransfer,
          matchedReceiptId: null,
          parentTransactionId: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        sameConnExternalIds.add(extTx.externalId);
        newInserted += 1;
      }

      const enriched =
        newInserted > 0
          ? await enrichNewTransactions({ autoCategorize: true })
          : { receiptsMatched: 0, autoCategorized: 0 };

      return {
        itemsSynced: newInserted,
        label,
        configJson: JSON.stringify({ lastFileName: params.fileName ?? null }),
        result: {
          connectionId,
          rowsParsed: parsed.transactions.length,
          newTransactionsInserted: newInserted,
          duplicatesSkipped,
          skippedRows: parsed.skippedRows,
          receiptsMatched: enriched.receiptsMatched,
          autoCategorized: enriched.autoCategorized,
        },
      };
    }
  );

  return result;
}
