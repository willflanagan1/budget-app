import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import type { AuthSessionInfo } from '@budget/shared';
import { getAppConfig, resolvePublicOrigin } from '../config.js';
import { db } from '../db/client.js';
import { connections } from '../db/schema.js';
import { decryptCredentials, signSessionToken } from '../lib/crypto.js';
import { OAuthStateStore } from '../lib/oauthState.js';
import { getAuthenticatedSession, isOwnerEmailAllowed } from '../middleware/auth.js';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

const pendingLoginStates = new OAuthStateStore<{ redirectUri: string }>();

async function resolveGoogleOAuthClient(): Promise<{ clientId: string; clientSecret: string } | null> {
  const cfg = getAppConfig();
  if (cfg.googleClientId && cfg.googleClientSecret) {
    return { clientId: cfg.googleClientId, clientSecret: cfg.googleClientSecret };
  }

  // Convenience fallback: reuse the OAuth client already saved in the Gmail connector
  const [gmailConn] = await db
    .select()
    .from(connections)
    .where(eq(connections.connectorId, 'gmail'));
  if (!gmailConn) return null;

  try {
    const creds = decryptCredentials(gmailConn.encryptedCredentials);
    if (creds.clientId && creds.clientSecret) {
      return { clientId: creds.clientId, clientSecret: creds.clientSecret };
    }
  } catch {
    return null;
  }
  return null;
}

export function createAuthRoutes() {
  const app = new Hono();

  app.get('/me', (c) => {
    const cfg = getAppConfig();
    if (cfg.authMode === 'none') {
      const info: AuthSessionInfo = {
        authRequired: false,
        authenticated: true,
        email: cfg.allowedOwnerEmails[0] ?? 'local@ledger',
        name: 'Local Owner',
      };
      return c.json(info);
    }

    const session = getAuthenticatedSession(c);
    const info: AuthSessionInfo = {
      authRequired: true,
      authenticated: Boolean(session),
      email: session?.email ?? null,
      name: session?.name ?? null,
    };
    return c.json(info);
  });

  app.get('/google/start', async (c) => {
    const cfg = getAppConfig();
    const client = await resolveGoogleOAuthClient();
    if (!client) {
      return c.json(
        { error: 'Google OAuth client is not configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)' },
        500
      );
    }

    const origin = resolvePublicOrigin(c.req.raw, cfg.apiOrigin);
    const redirectUri = `${origin}/api/auth/google/callback`;
    const state = pendingLoginStates.create({ redirectUri });

    const qs = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });

    return c.redirect(`${GOOGLE_AUTH_URL}?${qs.toString()}`);
  });

  app.get('/google/callback', async (c) => {
    const cfg = getAppConfig();
    const webOrigin = resolvePublicOrigin(c.req.raw, cfg.webOrigin);
    const code = c.req.query('code');
    const state = c.req.query('state');
    const errParam = c.req.query('error');

    if (errParam) {
      return c.redirect(`${webOrigin}/?auth_error=${encodeURIComponent(errParam)}`);
    }
    if (!code || !state) {
      return c.redirect(`${webOrigin}/?auth_error=missing_code`);
    }

    const pending = pendingLoginStates.consume(state);
    if (!pending) {
      return c.redirect(`${webOrigin}/?auth_error=invalid_state`);
    }

    const client = await resolveGoogleOAuthClient();
    if (!client) {
      return c.redirect(`${webOrigin}/?auth_error=oauth_not_configured`);
    }

    try {
      const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: client.clientId,
          client_secret: client.clientSecret,
          redirect_uri: pending.redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      if (!tokenRes.ok) {
        return c.redirect(`${webOrigin}/?auth_error=token_exchange_failed`);
      }

      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return c.redirect(`${webOrigin}/?auth_error=missing_access_token`);
      }

      const userRes = await fetch(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userRes.ok) {
        return c.redirect(`${webOrigin}/?auth_error=userinfo_failed`);
      }

      const profile = (await userRes.json()) as {
        email?: string;
        email_verified?: boolean;
        name?: string;
      };

      const email = profile.email?.trim().toLowerCase() ?? '';
      if (!email || !profile.email_verified) {
        return c.redirect(`${webOrigin}/?auth_error=unverified_email`);
      }

      if (!isOwnerEmailAllowed(email, cfg.allowedOwnerEmails)) {
        return c.redirect(`${webOrigin}/?auth_error=not_allowed`);
      }

      const maxAgeSeconds = cfg.sessionTtlDays * 86_400;
      const token = signSessionToken({
        email,
        name: profile.name ?? null,
        exp: Math.floor(Date.now() / 1000) + maxAgeSeconds,
      });

      const isHttps =
        cfg.isProduction ||
        c.req.header('x-forwarded-proto') === 'https' ||
        c.req.url.startsWith('https://');

      setCookie(c, cfg.sessionCookieName, token, {
        httpOnly: true,
        secure: isHttps,
        sameSite: 'Lax',
        path: '/',
        maxAge: maxAgeSeconds,
      });

      return c.redirect(`${webOrigin}/`);
    } catch {
      return c.redirect(`${webOrigin}/?auth_error=login_failed`);
    }
  });

  app.post('/logout', (c) => {
    const cfg = getAppConfig();
    deleteCookie(c, cfg.sessionCookieName, { path: '/' });
    return c.json({ ok: true });
  });

  return app;
}
