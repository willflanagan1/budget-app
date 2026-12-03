import { Hono } from 'hono';
import { z } from 'zod';
import { ProposedCategorySchema } from '@budget/shared';
import { AppError, parseOrThrow } from '../lib/errors.js';
import {
  applyCleanTaxonomy,
  proposeCleanTaxonomy,
  runAiRecategorization,
} from '../services/categoryRedoService.js';

export function createAiRoutes() {
  const app = new Hono();

  app.post('/categories/propose', async (c) => {
    try {
      return c.json(await proposeCleanTaxonomy());
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Failed to propose categories',
        400
      );
    }
  });

  app.post('/categories/apply', async (c) => {
    const data = parseOrThrow(
      z.object({ categories: z.array(ProposedCategorySchema).min(3) }),
      await c.req.json()
    );
    return c.json(await applyCleanTaxonomy(data.categories));
  });

  app.post('/recategorize', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const onlyUncategorized = Boolean(body?.onlyUncategorized);
    try {
      return c.json(await runAiRecategorization({ onlyUncategorized }));
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'AI categorization failed',
        400
      );
    }
  });

  return app;
}
