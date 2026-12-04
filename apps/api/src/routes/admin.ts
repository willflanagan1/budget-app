import { existsSync, rmSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { getAppConfig } from '../config.js';
import { libsqlClient } from '../db/client.js';
import { AppError } from '../lib/errors.js';

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'utf8');
const MAX_DB_BYTES = 50 * 1024 * 1024; // 50 MB

function getLocalDbFilePath(): string {
  const { databaseUrl } = getAppConfig();
  if (!databaseUrl.startsWith('file:')) {
    throw new AppError('Backup/restore is only supported for local file SQLite databases', 400);
  }
  return databaseUrl.replace(/^file:/, '');
}

export function createAdminRoutes() {
  const app = new Hono();

  app.get('/backup-db', async (c) => {
    const dbPath = getLocalDbFilePath();
    if (!existsSync(dbPath)) {
      throw new AppError('Database file not found', 404);
    }

    // Flush WAL if active so the single .db file is self-contained
    try {
      await libsqlClient.execute('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Non-fatal if not in WAL mode
    }

    const bytes = await readFile(dbPath);
    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="ledger-backup-${stamp}.db"`,
        'Cache-Control': 'no-store',
      },
    });
  });

  app.post('/restore-db', async (c) => {
    const dbPath = getLocalDbFilePath();
    const buf = Buffer.from(await c.req.arrayBuffer());

    if (buf.length < 100 || buf.length > MAX_DB_BYTES) {
      throw new AppError('Invalid database file size', 400);
    }
    if (!buf.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC)) {
      throw new AppError('Uploaded file is not a valid SQLite database (.db)', 400);
    }

    const tmpPath = `${dbPath}.restore.tmp`;
    await writeFile(tmpPath, buf);

    // Clear stale WAL/SHM sidecars before swapping in the new SQLite file
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${dbPath}${suffix}`)) {
        rmSync(`${dbPath}${suffix}`, { force: true });
      }
    }

    await rename(tmpPath, dbPath);

    const { isProduction } = getAppConfig();
    if (isProduction) {
      // Exit after flushing the response so Railway restarts cleanly on the restored DB inode
      setTimeout(() => {
        console.log('[admin] database restored — exiting for clean container restart');
        process.exit(1);
      }, 400);
    }

    return c.json({
      ok: true,
      bytes: buf.length,
      restarting: isProduction,
    });
  });

  return app;
}
