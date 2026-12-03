import { eq } from 'drizzle-orm';
import type { AutoSyncStatus, SyncPipelineRunSummary } from '@budget/shared';
import { getAppConfig } from '../config.js';
import { db } from '../db/client.js';
import { connections } from '../db/schema.js';
import { enrichNewTransactions } from '../integrations/core/enrichment.js';
import { runConnectionSync } from '../integrations/core/runner.js';
import { runGmailReceiptSync } from './receiptService.js';

export interface SyncPipelineDeps {
  getConnectedConnections: () => Promise<Array<{ id: string; connectorId: string }>>;
  syncBank: (connectionId: string) => Promise<{
    newTransactionsInserted: number;
    duplicatesSkipped: number;
  }>;
  syncGmail: (connectionId: string) => Promise<{
    receiptsParsed: number;
    transactionsMatched: number;
  }>;
  enrichUncategorized: () => Promise<{
    receiptsMatched: number;
    autoCategorized: number;
  }>;
}

const defaultDeps: SyncPipelineDeps = {
  async getConnectedConnections() {
    const rows = await db
      .select({ id: connections.id, connectorId: connections.connectorId })
      .from(connections)
      .where(eq(connections.status, 'connected'));
    return rows;
  },
  async syncBank(connectionId) {
    const res = await runConnectionSync(connectionId, { skipEnrichment: true });
    return {
      newTransactionsInserted: res.newTransactionsInserted,
      duplicatesSkipped: res.duplicatesSkipped,
    };
  },
  async syncGmail(connectionId) {
    const res = await runGmailReceiptSync(connectionId);
    return {
      receiptsParsed: res.receiptsParsed,
      transactionsMatched: res.transactionsMatched,
    };
  },
  async enrichUncategorized() {
    return enrichNewTransactions({ autoCategorize: true });
  },
};

export class SyncScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight: Promise<SyncPipelineRunSummary> | null = null;
  private lastRun: SyncPipelineRunSummary | null = null;
  private nextRunAt: string | null = null;
  private enabled = false;
  private intervalHours = 6;
  private readonly deps: SyncPipelineDeps;

  constructor(deps: SyncPipelineDeps = defaultDeps) {
    this.deps = deps;
  }

  /**
   * Executes the full enrichment pipeline with a single-flight lock:
   * 1. Sync all connected bank feeds (SimpleFIN)
   * 2. Sync Gmail order receipts & match against Amazon charges
   * 3. Run deterministic rules + Gemini Flash categorization on any uncategorized rows
   */
  async runPipeline(trigger: 'scheduled' | 'manual'): Promise<SyncPipelineRunSummary> {
    if (this.inFlight) {
      return this.inFlight;
    }

    const work = this.executePipeline(trigger).finally(() => {
      this.inFlight = null;
      if (this.enabled) {
        this.nextRunAt = new Date(Date.now() + this.intervalHours * 3_600_000).toISOString();
      }
    });

    this.inFlight = work;
    return work;
  }

  private async executePipeline(
    trigger: 'scheduled' | 'manual'
  ): Promise<SyncPipelineRunSummary> {
    const startedAt = new Date().toISOString();
    const errors: string[] = [];

    let banksSynced = 0;
    let newTransactionsInserted = 0;
    let duplicatesSkipped = 0;
    let receiptsParsed = 0;
    let receiptsMatched = 0;
    let autoCategorized = 0;

    const active = await this.deps.getConnectedConnections();

    // Step 1: Bank sync (SimpleFIN, etc.)
    const bankConns = active.filter((c) => c.connectorId === 'simplefin');
    for (const conn of bankConns) {
      try {
        const res = await this.deps.syncBank(conn.id);
        banksSynced += 1;
        newTransactionsInserted += res.newTransactionsInserted;
        duplicatesSkipped += res.duplicatesSkipped;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Bank sync (${conn.connectorId}): ${msg}`);
      }
    }

    // Step 2: Gmail receipts & matching
    const gmailConn = active.find((c) => c.connectorId === 'gmail');
    if (gmailConn) {
      try {
        const res = await this.deps.syncGmail(gmailConn.id);
        receiptsParsed += res.receiptsParsed;
        receiptsMatched += res.transactionsMatched;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`Gmail receipts: ${msg}`);
      }
    }

    // Step 3: Reconcile any remaining receipts + run rules & Gemini categorization
    try {
      const enriched = await this.deps.enrichUncategorized();
      receiptsMatched += enriched.receiptsMatched;
      autoCategorized += enriched.autoCategorized;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`Enrichment: ${msg}`);
    }

    const summary: SyncPipelineRunSummary = {
      startedAt,
      finishedAt: new Date().toISOString(),
      trigger,
      banksSynced,
      newTransactionsInserted,
      duplicatesSkipped,
      receiptsParsed,
      receiptsMatched,
      autoCategorized,
      errors,
    };

    this.lastRun = summary;
    return summary;
  }

  start(intervalHours?: number): void {
    const cfg = getAppConfig();
    if (!cfg.autoSyncEnabled) {
      this.enabled = false;
      this.nextRunAt = null;
      return;
    }

    this.stop();
    this.enabled = true;
    this.intervalHours = intervalHours ?? cfg.autoSyncIntervalHours;
    const intervalMs = this.intervalHours * 3_600_000;
    this.nextRunAt = new Date(Date.now() + intervalMs).toISOString();

    this.timer = setInterval(() => {
      void this.runPipeline('scheduled').then((res) => {
        console.log(
          `[auto-sync] completed: ${res.newTransactionsInserted} new tx, ${res.receiptsMatched} receipts matched, ${res.autoCategorized} categorized` +
            (res.errors.length ? ` (${res.errors.length} error(s))` : '')
        );
      });
    }, intervalMs);

    // Don't keep Node event loop alive during graceful shutdown
    this.timer.unref?.();
    console.log(
      `[auto-sync] scheduler active — runs every ${this.intervalHours}h (next: ${this.nextRunAt})`
    );
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.enabled = false;
    this.nextRunAt = null;
  }

  getStatus(): AutoSyncStatus {
    return {
      enabled: this.enabled,
      intervalHours: this.intervalHours,
      isRunning: this.inFlight !== null,
      nextRunAt: this.nextRunAt,
      lastRun: this.lastRun,
    };
  }
}

export const syncScheduler = new SyncScheduler();
