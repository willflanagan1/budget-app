import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { getAppConfig } from '../config.js';
import { verifySessionToken, type SessionPayload } from '../lib/crypto.js';

export function isOwnerEmailAllowed(email: string, allowedEmails: string[]): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized || allowedEmails.length === 0) return false;
  return allowedEmails.includes(normalized);
}

export function getAuthenticatedSession(c: Context): SessionPayload | null {
  const cfg = getAppConfig();
  const cookieVal = getCookie(c, cfg.sessionCookieName);
  if (!cookieVal) return null;

  const payload = verifySessionToken(cookieVal);
  if (!payload) return null;
  if (!isOwnerEmailAllowed(payload.email, cfg.allowedOwnerEmails)) return null;
  return payload;
}

/**
 * Cloud-ready single-owner auth middleware boundary (ADR-003 & ADR-006):
 * - AUTH_MODE=none (default local dev): passes through seamlessly as the local owner.
 * - AUTH_MODE=token: requires Authorization: Bearer <APP_AUTH_TOKEN>.
 * - AUTH_MODE=google: requires a valid signed HttpOnly owner session cookie
 *   (or optional Bearer APP_AUTH_TOKEN for automation/webhooks).
 */
export const ownerAuthMiddleware: MiddlewareHandler = async (c, next) => {
  const cfg = getAppConfig();
  if (cfg.authMode === 'none') {
    await next();
    return;
  }

  const authHeader = c.req.header('Authorization');
  const hasValidBearer =
    Boolean(cfg.appAuthToken) && authHeader === `Bearer ${cfg.appAuthToken}`;

  if (cfg.authMode === 'token') {
    if (!hasValidBearer) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    await next();
    return;
  }

  // AUTH_MODE === 'google'
  if (hasValidBearer || getAuthenticatedSession(c)) {
    await next();
    return;
  }

  return c.json({ error: 'Unauthorized' }, 401);
};
