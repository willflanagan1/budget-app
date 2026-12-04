import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getAppConfig } from './config.js';
import { connectorRegistry } from './integrations/core/registry.js';
import { GeminiConnector } from './integrations/gemini/connector.js';
import { GmailConnector } from './integrations/gmail/connector.js';
import { SimpleFinConnector } from './integrations/simplefin/connector.js';
import { handleAppError } from './lib/errors.js';
import { serveStaticSpa } from './lib/staticSpa.js';
import { ownerAuthMiddleware } from './middleware/auth.js';
import { createAdminRoutes } from './routes/admin.js';
import { createAiRoutes } from './routes/ai.js';
import { createAuthRoutes } from './routes/auth.js';
import { createBudgetRoutes } from './routes/budget.js';
import { createCategoryAndAccountRoutes } from './routes/categories.js';
import {
  createConnectionRoutes,
  createGmailOAuthCallbackRoute,
  createSyncPipelineRoutes,
} from './routes/connections.js';
import { createInsightsRoutes } from './routes/insights.js';
import { createTransactionRoutes } from './routes/transactions.js';

// Register active connectors in the generic registry
connectorRegistry.register(new SimpleFinConnector());
connectorRegistry.register(new GeminiConnector());
connectorRegistry.register(new GmailConnector());

export function createApp() {
  const app = new Hono();
  const cfg = getAppConfig();

  app.onError(handleAppError);

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || '*',
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Public healthcheck & OAuth endpoints
  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      service: 'budget-api',
      authMode: cfg.authMode,
      timestamp: new Date().toISOString(),
    })
  );

  app.route('/api/auth', createAuthRoutes());
  app.route('/api/connections/gmail', createGmailOAuthCallbackRoute());

  // Protect all remaining API endpoints behind single-owner auth middleware
  app.use('/api/*', ownerAuthMiddleware);

  app.route('/api/budget', createBudgetRoutes());
  app.route('/api', createTransactionRoutes());
  app.route('/api', createCategoryAndAccountRoutes());
  app.route('/api/ai', createAiRoutes());
  app.route('/api/insights', createInsightsRoutes());
  app.route('/api/connections', createConnectionRoutes());
  app.route('/api/sync', createSyncPipelineRoutes());
  app.route('/api/admin', createAdminRoutes());

  // In single-container cloud deployment, serve the built Vite PWA static assets
  const hasWebBundle = existsSync(resolve(cfg.webDistDir, 'index.html'));
  if (hasWebBundle) {
    app.get('*', (c) => {
      if (c.req.path.startsWith('/api/')) {
        return c.json({ error: 'Not found' }, 404);
      }
      return serveStaticSpa(c, cfg.webDistDir);
    });
  }

  return app;
}
