import { describe, expect, it, vi } from 'vitest';
import { SyncScheduler, type SyncPipelineDeps } from './schedulerService.js';

describe('SyncScheduler', () => {
  it('runs SimpleFIN -> Gmail -> Enrichment in strict order and guards against concurrent runs', async () => {
    const order: string[] = [];
    let releaseBank!: () => void;
    const bankGate = new Promise<void>((resolve) => {
      releaseBank = resolve;
    });

    const deps: SyncPipelineDeps = {
      getConnectedConnections: vi.fn(async () => [
        { id: 'c-sf', connectorId: 'simplefin' },
        { id: 'c-gm', connectorId: 'gmail' },
      ]),
      syncBank: vi.fn(async () => {
        order.push('bank:start');
        await bankGate;
        order.push('bank:end');
        return { newTransactionsInserted: 4, duplicatesSkipped: 1 };
      }),
      syncGmail: vi.fn(async () => {
        order.push('gmail');
        return { receiptsParsed: 2, transactionsMatched: 1 };
      }),
      enrichUncategorized: vi.fn(async () => {
        order.push('enrich');
        return { receiptsMatched: 1, autoCategorized: 3 };
      }),
    };

    const scheduler = new SyncScheduler(deps);
    const run1 = scheduler.runPipeline('manual');
    const run2 = scheduler.runPipeline('scheduled');

    // Second concurrent call must coalesce onto the in-flight run
    expect(scheduler.getStatus().isRunning).toBe(true);
    releaseBank();

    const [res1, res2] = await Promise.all([run1, run2]);
    expect(res1).toBe(res2);
    expect(order).toEqual(['bank:start', 'bank:end', 'gmail', 'enrich']);
    expect(deps.syncBank).toHaveBeenCalledTimes(1);
    expect(res1.newTransactionsInserted).toBe(4);
    expect(res1.receiptsParsed).toBe(2);
    expect(res1.receiptsMatched).toBe(2);
    expect(res1.autoCategorized).toBe(3);
    expect(res1.errors).toEqual([]);
    expect(scheduler.getStatus().isRunning).toBe(false);
    expect(scheduler.getStatus().lastRun).toEqual(res1);
  });

  it('isolates step failures so Gmail and enrichment still run if bank sync errors', async () => {
    const deps: SyncPipelineDeps = {
      getConnectedConnections: async () => [
        { id: 'c-sf', connectorId: 'simplefin' },
        { id: 'c-gm', connectorId: 'gmail' },
      ],
      syncBank: async () => {
        throw new Error('SimpleFIN rate limit');
      },
      syncGmail: async () => ({ receiptsParsed: 1, transactionsMatched: 1 }),
      enrichUncategorized: async () => ({ receiptsMatched: 0, autoCategorized: 2 }),
    };

    const scheduler = new SyncScheduler(deps);
    const summary = await scheduler.runPipeline('scheduled');

    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0]).toContain('SimpleFIN rate limit');
    expect(summary.receiptsParsed).toBe(1);
    expect(summary.autoCategorized).toBe(2);
  });
});
