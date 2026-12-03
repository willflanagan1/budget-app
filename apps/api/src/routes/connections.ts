import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  ConnectGeminiInputSchema,
  ConnectGmailOAuthInputSchema,
  ConnectSimpleFinInputSchema,
  type ConnectorInfo,
} from '@budget/shared';
import { getAppConfig, resolvePublicOrigin } from '../config.js';
import { db } from '../db/client.js';
import { connections, syncRuns } from '../db/schema.js';
import { importAppleCardCsv } from '../integrations/apple-card/connector.js';
import { upsertConnection } from '../integrations/core/connectionStore.js';
import { connectorRegistry } from '../integrations/core/registry.js';
import { runConnectionSync } from '../integrations/core/runner.js';
import {
  DEFAULT_GEMINI_FAST_MODEL,
  DEFAULT_GEMINI_REASONING_MODEL,
} from '../integrations/gemini/connector.js';
import {
  buildGmailAuthUrl,
  DEFAULT_AMAZON_GMAIL_QUERY,
  exchangeGmailAuthCode,
} from '../integrations/gmail/connector.js';
import { claimSimpleFinToken } from '../integrations/simplefin/connector.js';
import { decryptCredentials, encryptCredentials } from '../lib/crypto.js';
import { AppError, parseOrThrow } from '../lib/errors.js';
import { OAuthStateStore } from '../lib/oauthState.js';
import { runGmailReceiptSync } from '../services/receiptService.js';
import { syncScheduler } from '../services/schedulerService.js';

const pendingGmailOAuthStates = new OAuthStateStore<{
  connectionId: string;
  redirectUri: string;
}>();

function parseConfigJson(raw?: string | null): Record<string, unknown> {
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Public browser redirect callback for Gmail OAuth (mounted before auth middleware
 * so Google's redirect always completes cleanly; protected by CSRF state token).
 */
export function createGmailOAuthCallbackRoute() {
  const app = new Hono();

  app.get('/callback', async (c) => {
    const cfg = getAppConfig();
    const webOrigin = resolvePublicOrigin(c.req.raw, cfg.webOrigin);
    const code = c.req.query('code');
    const state = c.req.query('state');
    const errorParam = c.req.query('error');

    if (errorParam) {
      return c.redirect(
        `${webOrigin}/?tab=connections&gmail_error=${encodeURIComponent(errorParam)}`
      );
    }
    if (!code || !state) {
      return c.redirect(`${webOrigin}/?tab=connections&gmail_error=missing_code`);
    }

    const pending = pendingGmailOAuthStates.consume(state);
    if (!pending) {
      return c.redirect(`${webOrigin}/?tab=connections&gmail_error=invalid_state`);
    }

    try {
      const [conn] = await db
        .select()
        .from(connections)
        .where(eq(connections.id, pending.connectionId));
      if (!conn) throw new Error('Gmail connection record not found');

      const creds = decryptCredentials(conn.encryptedCredentials);
      if (!creds.clientId || !creds.clientSecret) {
        throw new Error('Missing Gmail OAuth client credentials');
      }

      const tokens = await exchangeGmailAuthCode({
        code,
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        redirectUri: pending.redirectUri,
      });

      const mergedCreds: Record<string, string> = {
        ...creds,
        accessToken: tokens.accessToken,
        expiresAt: tokens.expiresAt,
        ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
      };

      const gmail = connectorRegistry.getReceiptSourceConnector('gmail');
      const health = await gmail.healthCheck({
        connectionId: conn.id,
        credentials: mergedCreds,
        config: parseConfigJson(conn.configJson),
        cursor: null,
      });

      const nowIso = new Date().toISOString();
      await db
        .update(connections)
        .set({
          label: health.message || 'Gmail · Authorized',
          encryptedCredentials: encryptCredentials(mergedCreds),
          status: health.ok ? 'connected' : 'error',
          lastError: health.ok ? null : health.message ?? 'Gmail authorization failed',
          updatedAt: nowIso,
        })
        .where(eq(connections.id, conn.id));

      return c.redirect(`${webOrigin}/?tab=connections&gmail=connected`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'oauth_failed';
      return c.redirect(`${webOrigin}/?tab=connections&gmail_error=${encodeURIComponent(msg)}`);
    }
  });

  return app;
}

export function createConnectionRoutes() {
  const app = new Hono();

  app.get('/', async (c) => {
    const [saved, recentRuns] = await Promise.all([
      db.select().from(connections),
      db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(15),
    ]);

    const byId = new Map(saved.map((s) => [s.connectorId, s]));
    const simplefinConn = byId.get('simplefin');
    const appleCardConn = byId.get('apple_card_csv');
    const geminiConn = byId.get('gemini');
    const gmailConn = byId.get('gmail');
    const envGeminiConnected = !geminiConn && Boolean(process.env.GEMINI_API_KEY?.trim());

    const connectors: ConnectorInfo[] = [
      {
        id: 'simplefin',
        name: 'SimpleFIN Direct Bank Sync',
        kind: 'bank_sync',
        status: simplefinConn ? (simplefinConn.status as ConnectorInfo['status']) : 'disconnected',
        connectionId: simplefinConn?.id ?? null,
        label: simplefinConn?.label ?? null,
        lastSyncedAt: simplefinConn?.lastSyncedAt ?? null,
        lastError: simplefinConn?.lastError ?? null,
        config: {
          autoCategorize: true,
          ...parseConfigJson(simplefinConn?.configJson),
        },
      },
      {
        id: 'apple_card_csv',
        name: 'Apple Card (CSV Statement Import)',
        kind: 'bank_sync',
        status: appleCardConn ? (appleCardConn.status as ConnectorInfo['status']) : 'disconnected',
        connectionId: appleCardConn?.id ?? null,
        label: appleCardConn?.label ?? null,
        lastSyncedAt: appleCardConn?.lastSyncedAt ?? null,
        lastError: appleCardConn?.lastError ?? null,
        config: parseConfigJson(appleCardConn?.configJson),
      },
      {
        id: 'gemini',
        name: 'Google Gemini AI',
        kind: 'ai_provider',
        status: geminiConn
          ? (geminiConn.status as ConnectorInfo['status'])
          : envGeminiConnected
            ? 'connected'
            : 'disconnected',
        connectionId: geminiConn?.id ?? null,
        label:
          geminiConn?.label ??
          (envGeminiConnected ? `Connected via GEMINI_API_KEY (${DEFAULT_GEMINI_FAST_MODEL})` : null),
        lastSyncedAt: geminiConn?.lastSyncedAt ?? null,
        lastError: geminiConn?.lastError ?? null,
        config: {
          fastModel: DEFAULT_GEMINI_FAST_MODEL,
          reasoningModel: DEFAULT_GEMINI_REASONING_MODEL,
          ...parseConfigJson(geminiConn?.configJson),
        },
      },
      {
        id: 'gmail',
        name: 'Gmail Order Receipts (Amazon & Online)',
        kind: 'receipt_source',
        status: gmailConn ? (gmailConn.status as ConnectorInfo['status']) : 'disconnected',
        connectionId: gmailConn?.id ?? null,
        label: gmailConn?.label ?? null,
        lastSyncedAt: gmailConn?.lastSyncedAt ?? null,
        lastError: gmailConn?.lastError ?? null,
        config: {
          query: DEFAULT_AMAZON_GMAIL_QUERY,
          ...parseConfigJson(gmailConn?.configJson),
        },
      },
    ];

    return c.json({
      connectors,
      syncRuns: recentRuns,
      autoSync: syncScheduler.getStatus(),
    });
  });

  app.patch('/:id/config', async (c) => {
    const id = c.req.param('id');
    const [existing] = await db.select().from(connections).where(eq(connections.id, id));
    if (!existing) throw new AppError('Connection not found', 404);

    const patch = (await c.req.json()) as Record<string, unknown>;
    const merged = { ...parseConfigJson(existing.configJson), ...patch };

    await db
      .update(connections)
      .set({ configJson: JSON.stringify(merged), updatedAt: new Date().toISOString() })
      .where(eq(connections.id, id));

    return c.json({ ok: true, config: merged });
  });

  // --- SimpleFIN Direct Bank Sync Setup ---
  app.post('/simplefin', async (c) => {
    const data = parseOrThrow(ConnectSimpleFinInputSchema, await c.req.json());

    let accessUrl: string;
    try {
      accessUrl = await claimSimpleFinToken(data.setupTokenOrAccessUrl);
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Failed to claim SimpleFIN Setup Token',
        400
      );
    }

    const simplefin = connectorRegistry.getBankSyncConnector('simplefin');
    const health = await simplefin.healthCheck({
      connectionId: 'check',
      credentials: { accessUrl },
      config: {},
      cursor: null,
    });
    if (!health.ok) {
      throw new AppError(health.message || 'SimpleFIN connection check failed', 400);
    }

    const connectionId = await upsertConnection({
      connectorId: 'simplefin',
      label: `SimpleFIN · ${health.message ?? 'Connected'}`,
      credentials: { accessUrl },
      config: {
        sinceDate: data.sinceDate,
        autoCategorize: data.autoCategorize ?? true,
        useUpstreamCategories: false,
      },
      resetCursor: true,
    });

    const syncResult = await runConnectionSync(connectionId);
    return c.json({ connectionId, health, syncResult });
  });

  // --- Apple Card CSV Statement Import ---
  app.post('/apple-card/import', async (c) => {
    const body = await c.req.json();
    const csvText = typeof body?.csvText === 'string' ? body.csvText : '';
    const fileName = typeof body?.fileName === 'string' ? body.fileName : undefined;
    if (csvText.trim().length < 20) {
      throw new AppError('Please upload a valid Apple Card CSV statement', 400);
    }
    try {
      return c.json(await importAppleCardCsv({ csvText, fileName }));
    } catch (err) {
      throw new AppError(
        err instanceof Error ? err.message : 'Apple Card CSV import failed',
        400
      );
    }
  });

  // --- Gemini Setup ---
  app.post('/gemini', async (c) => {
    const data = parseOrThrow(ConnectGeminiInputSchema, await c.req.json());
    const apiKey = data.apiKey.trim();
    const fastModel = data.fastModel?.trim() || DEFAULT_GEMINI_FAST_MODEL;
    const reasoningModel = data.reasoningModel?.trim() || DEFAULT_GEMINI_REASONING_MODEL;

    const gemini = connectorRegistry.getAiProviderConnector('gemini');
    const health = await gemini.healthCheck({
      connectionId: 'check',
      credentials: { apiKey },
      config: { fastModel, reasoningModel },
      cursor: null,
    });
    if (!health.ok) {
      throw new AppError(health.message || 'Gemini API key verification failed', 400);
    }

    const label = `Gemini · ${fastModel} / ${reasoningModel}`;
    const connectionId = await upsertConnection({
      connectorId: 'gemini',
      label,
      credentials: { apiKey },
      config: { fastModel, reasoningModel },
      markSyncedNow: true,
    });

    return c.json({ connectionId, label, health });
  });

  // --- Gmail OAuth Start ---
  app.post('/gmail/oauth/start', async (c) => {
    const data = parseOrThrow(ConnectGmailOAuthInputSchema, await c.req.json());
    const cfg = getAppConfig();
    const apiOrigin = resolvePublicOrigin(c.req.raw, cfg.apiOrigin);
    const redirectUri = `${apiOrigin}/api/connections/gmail/callback`;
    const query = data.query?.trim() || DEFAULT_AMAZON_GMAIL_QUERY;

    const [existing] = await db
      .select()
      .from(connections)
      .where(eq(connections.connectorId, 'gmail'));

    let existingCreds: Record<string, string> = {};
    if (existing) {
      try {
        existingCreds = decryptCredentials(existing.encryptedCredentials);
      } catch {
        existingCreds = {};
      }
    }

    const connectionId = await upsertConnection({
      connectorId: 'gmail',
      label: existing?.label || 'Gmail · Awaiting Authorization',
      credentials: {
        ...existingCreds,
        clientId: data.clientId.trim(),
        clientSecret: data.clientSecret.trim(),
      },
      config: { query },
      status: existing?.status === 'connected' ? 'connected' : 'disconnected',
    });

    const state = pendingGmailOAuthStates.create({ connectionId, redirectUri });
    const authUrl = buildGmailAuthUrl({
      clientId: data.clientId.trim(),
      redirectUri,
      state,
    });

    return c.json({ authUrl, redirectUri });
  });

  // --- Unified Sync Trigger (Single Connector) ---
  app.post('/:id/sync', async (c) => {
    const id = c.req.param('id');
    const full = c.req.query('full') === 'true';

    const [conn] = await db.select().from(connections).where(eq(connections.id, id));
    if (!conn) throw new AppError('Connection not found', 404);

    if (conn.connectorId === 'gmail') {
      return c.json(await runGmailReceiptSync(id));
    }

    if (full) {
      await db
        .update(connections)
        .set({ syncCursor: null, updatedAt: new Date().toISOString() })
        .where(eq(connections.id, id));
    }
    return c.json(await runConnectionSync(id));
  });

  app.delete('/:id', async (c) => {
    await db.delete(connections).where(eq(connections.id, c.req.param('id')));
    return c.json({ ok: true });
  });

  return app;
}

export function createSyncPipelineRoutes() {
  const app = new Hono();

  app.get('/status', (c) => {
    return c.json(syncScheduler.getStatus());
  });

  app.post('/all', async (c) => {
    const summary = await syncScheduler.runPipeline('manual');
    return c.json(summary);
  });

  return app;
}
