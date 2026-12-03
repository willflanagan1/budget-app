import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { connections, syncRuns } from '../../db/schema.js';
import { encryptCredentials } from '../../lib/crypto.js';

export interface UpsertConnectionInput {
  connectorId: string;
  label: string;
  credentials: Record<string, string>;
  config: Record<string, unknown>;
  status?: 'connected' | 'disconnected' | 'error';
  resetCursor?: boolean;
  markSyncedNow?: boolean;
}

/**
 * Single source of truth for creating or updating a connector record in `connections`.
 */
export async function upsertConnection(input: UpsertConnectionInput): Promise<string> {
  const nowIso = new Date().toISOString();
  const encryptedCredentials = encryptCredentials(input.credentials);
  const configJson = JSON.stringify(input.config);
  const status = input.status ?? 'connected';

  const [existing] = await db
    .select()
    .from(connections)
    .where(eq(connections.connectorId, input.connectorId));

  if (existing) {
    await db
      .update(connections)
      .set({
        label: input.label,
        encryptedCredentials,
        configJson,
        status,
        lastError: null,
        ...(input.resetCursor ? { syncCursor: null } : {}),
        ...(input.markSyncedNow ? { lastSyncedAt: nowIso } : {}),
        updatedAt: nowIso,
      })
      .where(eq(connections.id, existing.id));
    return existing.id;
  }

  const id = randomUUID();
  await db.insert(connections).values({
    id,
    connectorId: input.connectorId,
    label: input.label,
    encryptedCredentials,
    configJson,
    syncCursor: null,
    status,
    lastSyncedAt: input.markSyncedNow ? nowIso : null,
    lastError: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
  return id;
}

export interface SyncRunOutcome<T> {
  itemsSynced: number;
  nextCursor?: string | null;
  label?: string;
  configJson?: string;
  result: T;
}

/**
 * Wraps any connector sync job with consistent `sync_runs` audit rows
 * and `connections` status / timestamp / error bookkeeping.
 */
export async function withSyncRun<T>(
  params: { connectionId: string; connectorId: string; updateConnectionOnError?: boolean },
  work: (runId: string) => Promise<SyncRunOutcome<T>>
): Promise<{ runId: string; result: T }> {
  const runId = randomUUID();
  const startedAt = new Date().toISOString();

  await db.insert(syncRuns).values({
    id: runId,
    connectionId: params.connectionId,
    connectorId: params.connectorId,
    status: 'running',
    startedAt,
    itemsSynced: 0,
  });

  try {
    const outcome = await work(runId);
    const finishedAt = new Date().toISOString();

    await db
      .update(connections)
      .set({
        ...(outcome.label !== undefined ? { label: outcome.label } : {}),
        ...(outcome.configJson !== undefined ? { configJson: outcome.configJson } : {}),
        ...(outcome.nextCursor !== undefined ? { syncCursor: outcome.nextCursor } : {}),
        status: 'connected',
        lastSyncedAt: finishedAt,
        lastError: null,
        updatedAt: finishedAt,
      })
      .where(eq(connections.id, params.connectionId));

    await db
      .update(syncRuns)
      .set({
        status: 'success',
        finishedAt,
        itemsSynced: outcome.itemsSynced,
      })
      .where(eq(syncRuns.id, runId));

    return { runId, result: outcome.result };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown sync error';
    const finishedAt = new Date().toISOString();

    if (params.updateConnectionOnError !== false) {
      await db
        .update(connections)
        .set({
          status: 'error',
          lastError: message,
          updatedAt: finishedAt,
        })
        .where(eq(connections.id, params.connectionId));
    }

    await db
      .update(syncRuns)
      .set({
        status: 'error',
        finishedAt,
        errorMessage: message,
      })
      .where(eq(syncRuns.id, runId));

    throw error;
  }
}
