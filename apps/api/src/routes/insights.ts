import { Hono } from 'hono';
import { BUDGET_MONTH_REGEX, getCurrentBudgetMonth } from '@budget/shared';
import { AppError } from '../lib/errors.js';
import { getMultiMonthTrends } from '../services/budgetService.js';
import {
  askYourMoney,
  generateMonthlyBriefing,
  getInsightsOverview,
} from '../services/insights/index.js';

export function createInsightsRoutes() {
  const app = new Hono();

  app.get('/trends', async (c) => {
    const month = c.req.query('month') || getCurrentBudgetMonth();
    const count = Math.min(Math.max(Number(c.req.query('months') || 3), 2), 12);
    return c.json(await getMultiMonthTrends(month, count));
  });

  app.get('/overview', async (c) => {
    const month = c.req.query('month') || getCurrentBudgetMonth();
    return c.json(await getInsightsOverview(month));
  });

  app.post('/briefing', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const month =
      typeof body?.month === 'string' && BUDGET_MONTH_REGEX.test(body.month)
        ? body.month
        : getCurrentBudgetMonth();
    try {
      return c.json({ briefing: await generateMonthlyBriefing(month) });
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Failed to generate AI briefing',
        400
      );
    }
  });

  app.post('/ask', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (question.length < 3 || question.length > 500) {
      throw new AppError('Please enter a question (3–500 characters)', 400);
    }
    try {
      return c.json(await askYourMoney(question));
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Failed to answer question',
        400
      );
    }
  });

  return app;
}
