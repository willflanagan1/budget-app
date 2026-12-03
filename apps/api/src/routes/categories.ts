import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  BUCKET_DEFAULT_GROUP,
  CreateCategoryInputSchema,
  UpdateCategoryInputSchema,
} from '@budget/shared';
import { db } from '../db/client.js';
import { accounts, categories } from '../db/schema.js';
import { AppError, parseOrThrow } from '../lib/errors.js';
import { getAllCategories } from '../services/budgetService.js';

export function createCategoryAndAccountRoutes() {
  const app = new Hono();

  app.get('/categories', async (c) => {
    return c.json({ categories: await getAllCategories() });
  });

  app.post('/categories', async (c) => {
    const data = parseOrThrow(CreateCategoryInputSchema, await c.req.json());
    const nowIso = new Date().toISOString();
    const id = randomUUID();
    const groupName = data.groupName?.trim() || BUCKET_DEFAULT_GROUP[data.bucket];

    await db.insert(categories).values({
      id,
      name: data.name.trim(),
      groupName,
      bucket: data.bucket,
      isWatchlist: data.isWatchlist ?? false,
      monthlyTargetCents: data.monthlyTargetCents ?? null,
      externalId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    const [created] = await db.select().from(categories).where(eq(categories.id, id));
    return c.json({ category: created }, 201);
  });

  app.patch('/categories/:id', async (c) => {
    const id = c.req.param('id');
    const [existing] = await db.select().from(categories).where(eq(categories.id, id));
    if (!existing) throw new AppError('Category not found', 404);

    const data = parseOrThrow(UpdateCategoryInputSchema, await c.req.json());
    const nowIso = new Date().toISOString();

    await db
      .update(categories)
      .set({
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.bucket !== undefined ? { bucket: data.bucket } : {}),
        ...(data.isWatchlist !== undefined ? { isWatchlist: data.isWatchlist } : {}),
        ...(data.monthlyTargetCents !== undefined
          ? { monthlyTargetCents: data.monthlyTargetCents }
          : {}),
        updatedAt: nowIso,
      })
      .where(eq(categories.id, id));

    const [updated] = await db.select().from(categories).where(eq(categories.id, id));
    return c.json({ category: updated });
  });

  app.delete('/categories/:id', async (c) => {
    await db.delete(categories).where(eq(categories.id, c.req.param('id')));
    return c.json({ ok: true });
  });

  app.get('/accounts', async (c) => {
    const rows = await db.select().from(accounts);
    return c.json({ accounts: rows });
  });

  return app;
}
