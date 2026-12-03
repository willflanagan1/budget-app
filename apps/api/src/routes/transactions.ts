import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { SplitTransactionInputSchema, UpdateTransactionInputSchema } from '@budget/shared';
import { db } from '../db/client.js';
import { categoryRules, transactions } from '../db/schema.js';
import { AppError, parseOrThrow } from '../lib/errors.js';
import { getHydratedTransactions } from '../services/budgetService.js';
import {
  getReceiptDetail,
  reconcileStoredReceipts,
  splitTransaction,
} from '../services/receiptService.js';

export function createTransactionRoutes() {
  const app = new Hono();

  app.get('/transactions', async (c) => {
    const month = c.req.query('month');
    const bucket = c.req.query('bucket');
    const categoryId = c.req.query('categoryId');
    const search = c.req.query('search')?.trim().toLowerCase();

    let list = await getHydratedTransactions(month || undefined);

    if (bucket && bucket !== 'all') {
      list = list.filter((tx) => {
        if (bucket === 'uncategorized') return !tx.categoryId && !tx.isTransfer;
        return tx.categoryBucket === bucket;
      });
    }
    if (categoryId) {
      list = list.filter((tx) => tx.categoryId === categoryId);
    }
    if (search) {
      list = list.filter((tx) =>
        `${tx.cleanPayee} ${tx.rawPayee} ${tx.memo ?? ''} ${tx.categoryName ?? ''} ${tx.receiptSummary ?? ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    return c.json({ transactions: list });
  });

  app.patch('/transactions/:id', async (c) => {
    const id = c.req.param('id');
    const [existing] = await db.select().from(transactions).where(eq(transactions.id, id));
    if (!existing) {
      throw new AppError('Transaction not found', 404);
    }

    const data = parseOrThrow(UpdateTransactionInputSchema, await c.req.json());
    const nowIso = new Date().toISOString();
    const updates: Partial<typeof transactions.$inferInsert> = { updatedAt: nowIso };

    if (data.categoryId !== undefined) {
      updates.categoryId = data.categoryId;
      updates.categorySource = data.categoryId ? 'user' : 'uncategorized';
      updates.aiConfidence = null;
    }
    if (data.budgetMonth !== undefined) {
      updates.budgetMonth = data.budgetMonth;
      updates.budgetMonthLocked = true;
    }
    if (data.cleanPayee !== undefined) updates.cleanPayee = data.cleanPayee;
    if (data.memo !== undefined) updates.memo = data.memo;
    if (data.unlinkReceipt) updates.matchedReceiptId = null;

    await db.update(transactions).set(updates).where(eq(transactions.id, id));

    if (data.rememberRule && data.categoryId) {
      const pattern = (existing.rawPayee || existing.cleanPayee).trim().toLowerCase();
      if (pattern.length >= 2) {
        await db
          .insert(categoryRules)
          .values({
            id: randomUUID(),
            matchPattern: pattern,
            categoryId: data.categoryId,
            cleanPayeeOverride: data.cleanPayee ?? existing.cleanPayee,
            createdAt: nowIso,
          })
          .onConflictDoUpdate({
            target: categoryRules.matchPattern,
            set: {
              categoryId: data.categoryId,
              cleanPayeeOverride: data.cleanPayee ?? existing.cleanPayee,
            },
          });
      }
    }

    const [updated] = await getHydratedTransactions(
      updates.budgetMonth ?? existing.budgetMonth
    ).then((list) => list.filter((t) => t.id === id));

    return c.json({ transaction: updated });
  });

  app.post('/transactions/:id/split', async (c) => {
    const id = c.req.param('id');
    const data = parseOrThrow(SplitTransactionInputSchema, await c.req.json());
    try {
      await splitTransaction(id, data);
      return c.json({ ok: true });
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Unable to split transaction',
        400
      );
    }
  });

  app.get('/receipts/:id', async (c) => {
    const detail = await getReceiptDetail(c.req.param('id'));
    if (!detail) throw new AppError('Receipt not found', 404);
    return c.json({ receipt: detail });
  });

  app.post('/receipts/reconcile', async (c) => {
    const matched = await reconcileStoredReceipts();
    return c.json({ transactionsMatched: matched });
  });

  return app;
}
