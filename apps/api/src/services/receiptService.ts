import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  isAmazonPayee,
  isoDayDiff,
  toBudgetMonth,
  type ReceiptDetail,
  type SplitTransactionInput,
} from '@budget/shared';
import { db } from '../db/client.js';
import { connections, receiptItems, receipts, transactions } from '../db/schema.js';
import { withSyncRun } from '../integrations/core/connectionStore.js';
import { connectorRegistry } from '../integrations/core/registry.js';
import { decryptCredentials, encryptCredentials } from '../lib/crypto.js';
import { extractReceiptWithAi } from './aiService.js';

export interface MatchCandidateTx {
  id: string;
  postedDate: string;
  transactionDate: string;
  budgetMonthLocked: boolean;
  amountCents: number;
  rawPayee: string;
  cleanPayee: string;
  matchedReceiptId: string | null;
}

export interface MatchCandidateReceipt {
  id: string;
  merchant: string;
  orderDate: string;
  totalCents: number;
  summary: string;
  itemPricesCents: number[];
}

/**
 * Pure matching engine (unit-tested):
 * Matches Amazon / online order receipts against bank transactions within a -2 to +10 day window.
 * Supports exact total matches, 2-order combined batch charges, and single-item split-shipment matches.
 */
export function findBestReceiptMatches(
  txList: MatchCandidateTx[],
  receiptList: MatchCandidateReceipt[]
): Array<{ transactionId: string; receiptId: string; matchType: 'exact' | 'split_item' | 'batch' }> {
  const matches: Array<{
    transactionId: string;
    receiptId: string;
    matchType: 'exact' | 'split_item' | 'batch';
  }> = [];
  const usedTxIds = new Set<string>();
  const usedReceiptIds = new Set<string>();

  const unmatchedAmazonTxs = txList.filter(
    (t) => !t.matchedReceiptId && isAmazonPayee(`${t.rawPayee} ${t.cleanPayee}`)
  );

  // Pass 1: Exact total matches within [-2, +10] day window (prefer closest date)
  for (const receipt of receiptList) {
    if (receipt.totalCents === 0) continue;

    let bestTx: MatchCandidateTx | null = null;
    let bestAbsDays = Infinity;

    for (const tx of unmatchedAmazonTxs) {
      if (usedTxIds.has(tx.id)) continue;

      const expectedTxCents = -receipt.totalCents;
      if (tx.amountCents !== expectedTxCents) continue;

      const deltaDays = isoDayDiff(receipt.orderDate, tx.postedDate);
      if (deltaDays < -2 || deltaDays > 10) continue;

      if (Math.abs(deltaDays) < bestAbsDays) {
        bestAbsDays = Math.abs(deltaDays);
        bestTx = tx;
      }
    }

    if (bestTx) {
      usedTxIds.add(bestTx.id);
      usedReceiptIds.add(receipt.id);
      matches.push({ transactionId: bestTx.id, receiptId: receipt.id, matchType: 'exact' });
    }
  }

  // Pass 2: Combined 2-order batch charges (two orders within [-2, +10] days whose totals sum to the card charge)
  const unusedReceipts = receiptList.filter((r) => !usedReceiptIds.has(r.id) && r.totalCents > 0);
  for (const tx of unmatchedAmazonTxs) {
    if (usedTxIds.has(tx.id) || tx.amountCents >= 0) continue;
    const chargeCents = -tx.amountCents;

    const windowReceipts = unusedReceipts.filter((r) => {
      if (usedReceiptIds.has(r.id)) return false;
      const d = isoDayDiff(r.orderDate, tx.postedDate);
      return d >= -2 && d <= 10;
    });

    let foundPair: [MatchCandidateReceipt, MatchCandidateReceipt] | null = null;
    for (let i = 0; i < windowReceipts.length && !foundPair; i += 1) {
      for (let j = i + 1; j < windowReceipts.length; j += 1) {
        if (windowReceipts[i]!.totalCents + windowReceipts[j]!.totalCents === chargeCents) {
          foundPair = [windowReceipts[i]!, windowReceipts[j]!];
          break;
        }
      }
    }

    if (foundPair) {
      usedTxIds.add(tx.id);
      usedReceiptIds.add(foundPair[0].id);
      usedReceiptIds.add(foundPair[1].id);
      // Link primary (larger) receipt to the transaction
      const primary =
        foundPair[0].totalCents >= foundPair[1].totalCents ? foundPair[0] : foundPair[1];
      matches.push({ transactionId: tx.id, receiptId: primary.id, matchType: 'batch' });
    }
  }

  // Pass 3: Split-shipment matches (ONLY on multi-item receipts where bank charge equals one item + 0–10.5% tax)
  for (const tx of unmatchedAmazonTxs) {
    if (usedTxIds.has(tx.id) || tx.amountCents >= 0) continue;
    const chargeCents = -tx.amountCents;

    let bestReceipt: MatchCandidateReceipt | null = null;
    let bestScore = Infinity;

    for (const receipt of receiptList) {
      if (usedReceiptIds.has(receipt.id) || receipt.totalCents <= 0) continue;
      if (receipt.itemPricesCents.length < 2) continue;
      if (chargeCents >= receipt.totalCents) continue;

      const deltaDays = isoDayDiff(receipt.orderDate, tx.postedDate);
      if (deltaDays < -2 || deltaDays > 10) continue;

      for (const itemPrice of receipt.itemPricesCents) {
        if (itemPrice <= 0) continue;
        if (chargeCents >= itemPrice && chargeCents <= Math.round(itemPrice * 1.105)) {
          const score = Math.abs(deltaDays) * 100 + (chargeCents - itemPrice);
          if (score < bestScore) {
            bestScore = score;
            bestReceipt = receipt;
          }
        }
      }
    }

    if (bestReceipt) {
      usedTxIds.add(tx.id);
      matches.push({
        transactionId: tx.id,
        receiptId: bestReceipt.id,
        matchType: 'split_item',
      });
    }
  }

  return matches;
}

export async function runGmailReceiptSync(connectionId: string): Promise<{
  messagesFetched: number;
  receiptsParsed: number;
  transactionsMatched: number;
}> {
  const [conn] = await db.select().from(connections).where(eq(connections.id, connectionId));
  if (!conn || conn.connectorId !== 'gmail') {
    throw new Error('Gmail connection not found');
  }

  const gmail = connectorRegistry.getReceiptSourceConnector('gmail');

  const { result } = await withSyncRun(
    { connectionId: conn.id, connectorId: 'gmail' },
    async () => {
      const credentials = decryptCredentials(conn.encryptedCredentials);
      const config = JSON.parse(conn.configJson || '{}') as Record<string, unknown>;

      const existingReceipts = await db.select().from(receipts);
      const seenRawMsgIds = new Set(
        existingReceipts.map((r) => r.rawMessageId).filter((v): v is string => Boolean(v))
      );

      const payload = await gmail.fetchReceipts(
        {
          connectionId: conn.id,
          credentials,
          config,
          cursor: conn.syncCursor,
        },
        { maxMessages: 350, knownMessageIds: seenRawMsgIds }
      );

      if (payload.updatedCredentials) {
        await db
          .update(connections)
          .set({
            encryptedCredentials: encryptCredentials(payload.updatedCredentials),
            updatedAt: new Date().toISOString(),
          })
          .where(eq(connections.id, conn.id));
      }

      let receiptsParsed = 0;
      const nowIso = new Date().toISOString();
      const AI_CONCURRENCY = 5;

      for (let i = 0; i < payload.messages.length; i += AI_CONCURRENCY) {
        const batch = payload.messages.slice(i, i + AI_CONCURRENCY);
        const extractedBatch = await Promise.all(
          batch.map(async (msg) => {
            try {
              const extracted = await extractReceiptWithAi(msg);
              return { msg, extracted };
            } catch {
              return null;
            }
          })
        );

        for (const itemResult of extractedBatch) {
          if (!itemResult) continue;
          const { msg, extracted } = itemResult;
          if (seenRawMsgIds.has(msg.rawMessageId)) continue;

          if (!extracted.isOrderReceipt || extracted.totalCents === 0) {
            await db.insert(receipts).values({
              id: randomUUID(),
              connectionId: conn.id,
              rawMessageId: msg.rawMessageId,
              merchant: extracted.merchant || 'Non-receipt',
              orderId: null,
              orderDate: msg.receivedDate,
              totalCents: 0,
              summary: 'Skipped (not an order receipt)',
              createdAt: nowIso,
            });
            seenRawMsgIds.add(msg.rawMessageId);
            continue;
          }

          const itemNames = extracted.items.map((item) =>
            item.quantity > 1 ? `${item.quantity}x ${item.title}` : item.title
          );
          const summary =
            itemNames.length > 0
              ? itemNames.slice(0, 3).join(', ') +
                (itemNames.length > 3 ? ` (+${itemNames.length - 3} more)` : '')
              : extracted.merchant;

          const receiptId = randomUUID();
          const signedTotal = extracted.isRefund
            ? -Math.abs(extracted.totalCents)
            : Math.abs(extracted.totalCents);

          await db.insert(receipts).values({
            id: receiptId,
            connectionId: conn.id,
            rawMessageId: msg.rawMessageId,
            merchant: extracted.merchant || 'Amazon',
            orderId: extracted.orderId,
            orderDate: /^\d{4}-\d{2}-\d{2}$/.test(extracted.orderDate)
              ? extracted.orderDate
              : msg.receivedDate,
            totalCents: signedTotal,
            summary,
            createdAt: nowIso,
          });

          for (const item of extracted.items) {
            await db.insert(receiptItems).values({
              id: randomUUID(),
              receiptId,
              title: item.title,
              quantity: item.quantity,
              unitPriceCents: item.unitPriceCents,
              suggestedCategory: item.suggestedCategory,
            });
          }

          seenRawMsgIds.add(msg.rawMessageId);
          receiptsParsed += 1;
        }
      }

      const transactionsMatched = await reconcileStoredReceipts();

      return {
        itemsSynced: receiptsParsed + transactionsMatched,
        nextCursor: payload.nextCursor ?? conn.syncCursor,
        result: {
          messagesFetched: payload.messages.length,
          receiptsParsed,
          transactionsMatched,
        },
      };
    }
  );

  return result;
}

export async function reconcileStoredReceipts(): Promise<number> {
  const [allTxs, allReceipts, allItems] = await Promise.all([
    db.select().from(transactions),
    db.select().from(receipts),
    db.select().from(receiptItems),
  ]);

  const itemsByReceipt = new Map<string, number[]>();
  for (const item of allItems) {
    const list = itemsByReceipt.get(item.receiptId) ?? [];
    list.push(item.unitPriceCents * item.quantity);
    itemsByReceipt.set(item.receiptId, list);
  }

  const validReceipts: MatchCandidateReceipt[] = allReceipts
    .filter((r) => r.totalCents !== 0)
    .map((r) => ({
      id: r.id,
      merchant: r.merchant,
      orderDate: r.orderDate,
      totalCents: r.totalCents,
      summary: r.summary,
      itemPricesCents: itemsByReceipt.get(r.id) ?? [],
    }));

  const matches = findBestReceiptMatches(allTxs, validReceipts);
  const receiptById = new Map(allReceipts.map((r) => [r.id, r]));
  const txById = new Map(allTxs.map((t) => [t.id, t]));
  const nowIso = new Date().toISOString();

  for (const match of matches) {
    const tx = txById.get(match.transactionId);
    const receipt = receiptById.get(match.receiptId);
    if (!tx || !receipt) continue;

    // Bonus from ADR-001: If Amazon ordered on the 31st and shipped/posted on the 2nd,
    // upgrade transactionDate to receipt.orderDate (while keeping postedDate immutable!).
    const upgradedTransactionDate =
      receipt.orderDate < tx.postedDate ? receipt.orderDate : tx.transactionDate;
    const upgradedBudgetMonth = tx.budgetMonthLocked
      ? tx.budgetMonth
      : toBudgetMonth(upgradedTransactionDate);

    await db
      .update(transactions)
      .set({
        matchedReceiptId: receipt.id,
        transactionDate: upgradedTransactionDate,
        budgetMonth: upgradedBudgetMonth,
        updatedAt: nowIso,
      })
      .where(eq(transactions.id, tx.id));
  }

  return matches.length;
}

export async function getReceiptDetail(receiptId: string): Promise<ReceiptDetail | null> {
  const [rec] = await db.select().from(receipts).where(eq(receipts.id, receiptId));
  if (!rec) return null;
  const items = await db
    .select()
    .from(receiptItems)
    .where(eq(receiptItems.receiptId, receiptId));

  return {
    id: rec.id,
    merchant: rec.merchant,
    orderId: rec.orderId,
    orderDate: rec.orderDate,
    totalCents: rec.totalCents,
    summary: rec.summary,
    items,
  };
}

export async function splitTransaction(
  transactionId: string,
  input: SplitTransactionInput
): Promise<void> {
  const [parent] = await db.select().from(transactions).where(eq(transactions.id, transactionId));
  if (!parent) {
    throw new Error('Transaction not found');
  }

  const sumSplits = input.splits.reduce((acc, s) => acc + s.amountCents, 0);
  if (sumSplits !== parent.amountCents) {
    throw new Error(
      `Split amounts (${sumSplits} cents) must equal original transaction (${parent.amountCents} cents)`
    );
  }

  const nowIso = new Date().toISOString();

  // Replace parent row with split children carrying parentTransactionId for traceability
  for (let i = 0; i < input.splits.length; i += 1) {
    const part = input.splits[i]!;
    if (i === 0) {
      await db
        .update(transactions)
        .set({
          cleanPayee: part.cleanPayee,
          amountCents: part.amountCents,
          categoryId: part.categoryId,
          categorySource: part.categoryId ? 'user' : 'uncategorized',
          memo: part.memo ?? parent.memo,
          updatedAt: nowIso,
        })
        .where(eq(transactions.id, parent.id));
    } else {
      await db.insert(transactions).values({
        id: randomUUID(),
        connectionId: parent.connectionId,
        accountId: parent.accountId,
        externalId: parent.externalId ? `${parent.externalId}:split:${i}` : null,
        postedDate: parent.postedDate,
        transactionDate: parent.transactionDate,
        budgetMonth: parent.budgetMonth,
        budgetMonthLocked: parent.budgetMonthLocked,
        amountCents: part.amountCents,
        rawPayee: parent.rawPayee,
        cleanPayee: part.cleanPayee,
        memo: part.memo ?? parent.memo,
        categoryId: part.categoryId,
        categorySource: part.categoryId ? 'user' : 'uncategorized',
        aiConfidence: null,
        isPending: parent.isPending,
        isTransfer: parent.isTransfer,
        matchedReceiptId: parent.matchedReceiptId,
        parentTransactionId: parent.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }
}
