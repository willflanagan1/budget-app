import 'dotenv/config';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { getAppConfig } from './config.js';
import { initializeDatabase } from './db/client.js';
import { syncScheduler } from './services/schedulerService.js';

async function main() {
  const cfg = getAppConfig();
  await initializeDatabase();
  const app = createApp();

  syncScheduler.start();

  const server = serve({ fetch: app.fetch, port: cfg.port }, (info) => {
    console.log(
      `[budget-api] listening on http://localhost:${info.port} (env=${cfg.nodeEnv}, auth=${cfg.authMode})`
    );
  });

  const shutdown = () => {
    syncScheduler.stop();
    server.close();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[budget-api] failed to start:', err);
  process.exit(1);
});
