import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodTypeAny, z } from 'zod';

export class AppError extends Error {
  readonly status: ContentfulStatusCode;
  readonly details?: unknown;

  constructor(message: string, status: ContentfulStatusCode = 400, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.details = details;
  }
}

export function parseOrThrow<S extends ZodTypeAny>(schema: S, raw: unknown): z.output<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError('Validation failed', 400, parsed.error.flatten());
  }
  return parsed.data;
}

export function handleAppError(err: unknown, c: Context) {
  if (err instanceof AppError) {
    return c.json(
      err.details ? { error: err.details, message: err.message } : { error: err.message },
      err.status
    );
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[api-error]', err);
  return c.json({ error: message }, 500);
}
