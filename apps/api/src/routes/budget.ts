import { Hono } from 'hono';
import { BUDGET_MONTH_REGEX, BudgetMonthConfigSchema, ISO_DATE_REGEX } from '@budget/shared';
import { db } from '../db/client.js';
import { budgetMonths } from '../db/schema.js';
import { AppError, parseOrThrow } from '../lib/errors.js';
import { getFlexMonthSummary } from '../services/budgetService.js';

export function createBudgetRoutes() {
  const app = new Hono();

  app.get('/:month', async (c) => {
    const month = c.req.param('month');
    if (!BUDGET_MONTH_REGEX.test(month)) {
      throw new AppError('Invalid budget month format (expected YYYY-MM)', 400);
    }
    const todayParam = c.req.query('today');
    const todayIso = todayParam && ISO_DATE_REGEX.test(todayParam) ? todayParam : undefined;
    return c.json(await getFlexMonthSummary(month, todayIso));
  });

  app.put('/:month', async (c) => {
    const month = c.req.param('month');
    if (!BUDGET_MONTH_REGEX.test(month)) {
      throw new AppError('Invalid budget month format (expected YYYY-MM)', 400);
    }

    const todayParam = c.req.query('today');
    const todayIso = todayParam && ISO_DATE_REGEX.test(todayParam) ? todayParam : undefined;

    const body = await c.req.json();
    const data = parseOrThrow(BudgetMonthConfigSchema, { ...body, budgetMonth: month });
    const nowIso = new Date().toISOString();

    await db
      .insert(budgetMonths)
      .values({
        budgetMonth: month,
        expectedIncomeCents: data.expectedIncomeCents,
        fixedTargetCents: data.fixedTargetCents,
        savingsTargetCents: data.savingsTargetCents,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: budgetMonths.budgetMonth,
        set: {
          expectedIncomeCents: data.expectedIncomeCents,
          fixedTargetCents: data.fixedTargetCents,
          savingsTargetCents: data.savingsTargetCents,
          updatedAt: nowIso,
        },
      });

    return c.json(await getFlexMonthSummary(month, todayIso));
  });

  return app;
}
