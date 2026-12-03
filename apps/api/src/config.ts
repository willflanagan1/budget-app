import { resolve } from 'node:path';

export type AuthMode = 'none' | 'google' | 'token';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  databaseUrl: string;
  databaseAuthToken?: string;
  authMode: AuthMode;
  allowedOwnerEmails: string[];
  googleClientId?: string;
  googleClientSecret?: string;
  appAuthToken?: string;
  sessionCookieName: string;
  sessionTtlDays: number;
  apiOrigin?: string;
  webOrigin?: string;
  autoSyncEnabled: boolean;
  autoSyncIntervalHours: number;
  webDistDir: string;
}

function parseAuthMode(raw?: string): AuthMode {
  const val = raw?.trim().toLowerCase();
  if (val === 'google' || val === 'token') return val;
  return 'none';
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getAppConfig(): AppConfig {
  const port = parsePositiveNumber(process.env.PORT, 3001);
  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  const isProduction = nodeEnv === 'production';
  const defaultDbPath = resolve(process.cwd(), '../../data/budget.db');
  const databaseUrl = process.env.DATABASE_URL?.trim() || `file:${defaultDbPath}`;

  const allowedOwnerEmails = (process.env.ALLOWED_OWNER_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const authMode = parseAuthMode(process.env.AUTH_MODE);
  const autoSyncEnabled =
    process.env.AUTO_SYNC_ENABLED !== undefined
      ? process.env.AUTO_SYNC_ENABLED.toLowerCase() !== 'false'
      : process.env.VITEST !== 'true';
  const autoSyncIntervalHours = parsePositiveNumber(process.env.AUTO_SYNC_INTERVAL_HOURS, 6);

  const webDistDir =
    process.env.WEB_DIST_DIR?.trim() || resolve(process.cwd(), '../web/dist');

  return {
    port,
    nodeEnv,
    isProduction,
    databaseUrl,
    databaseAuthToken: process.env.DATABASE_AUTH_TOKEN?.trim() || undefined,
    authMode,
    allowedOwnerEmails,
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined,
    appAuthToken: process.env.APP_AUTH_TOKEN?.trim() || undefined,
    sessionCookieName: 'ledger_session',
    sessionTtlDays: parsePositiveNumber(process.env.SESSION_TTL_DAYS, 30),
    apiOrigin: process.env.API_ORIGIN?.trim() || undefined,
    webOrigin: process.env.WEB_ORIGIN?.trim() || undefined,
    autoSyncEnabled,
    autoSyncIntervalHours,
    webDistDir,
  };
}

/**
 * Resolves the public origin for OAuth redirect URLs, honoring reverse-proxy headers on Railway.
 */
export function resolvePublicOrigin(req: Request, fallbackOrigin?: string): string {
  if (fallbackOrigin) return fallbackOrigin.replace(/\/+$/, '');
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwardedProto && forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}
