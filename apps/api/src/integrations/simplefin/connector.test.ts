import { describe, expect, it } from 'vitest';
import { normalizeSimpleFinPayload } from './connector.js';
import { isCrossConnectorDuplicate } from '../core/runner.js';

describe('SimpleFIN payload normalization', () => {
  it('preserves transacted_at vs posted dates and converts dollar strings to exact integer cents', () => {
    const nov30 = Math.floor(Date.parse('2026-11-30T22:00:00Z') / 1000);
    const dec02 = Math.floor(Date.parse('2026-12-02T12:00:00Z') / 1000);

    const payload = normalizeSimpleFinPayload({
      accounts: [
        {
          id: 'acct-1',
          name: 'Sapphire Reserve',
          balance: '-1245.67',
          org: { name: 'Chase' },
          transactions: [
            {
              id: 'tx-1',
              posted: dec02,
              transacted_at: nov30,
              amount: '-118.40',
              description: 'WHOLE FOODS MKT #104',
              payee: 'Whole Foods Market',
              pending: false,
            },
            {
              id: 'tx-pending',
              posted: 0,
              transacted_at: dec02,
              amount: '-19.99',
              description: 'AMZN MKTP US*1A2B',
              pending: true,
            },
          ],
        },
        {
          id: 'acct-rh',
          name: 'Robinhood individual (1819)',
          balance: '477.00',
          org: { name: 'Robinhood' },
          transactions: [
            {
              id: 'tx-trade',
              posted: dec02,
              transacted_at: dec02,
              amount: '-3200.00',
              description: 'Buy Shares of VTI',
              pending: false,
            },
          ],
        },
      ],
    });

    expect(payload.accounts[0]?.name).toBe('Chase · Sapphire Reserve');
    expect(payload.accounts[0]?.balanceCents).toBe(-124567);
    expect(payload.accounts[0]?.type).toBe('creditCard');

    // Investment account balance is synced, but internal brokerage trades are skipped!
    expect(payload.accounts[1]?.type).toBe('investment');
    expect(payload.accounts[1]?.balanceCents).toBe(47700);
    expect(payload.transactions).toHaveLength(2);

    expect(payload.transactions[0]?.transactionDate).toBe('2026-11-30');
    expect(payload.transactions[0]?.postedDate).toBe('2026-12-02');
    expect(payload.transactions[0]?.amountCents).toBe(-11840);
    expect(payload.transactions[0]?.isPending).toBe(false);

    expect(payload.transactions[1]?.isPending).toBe(true);
    expect(payload.transactions[1]?.transactionDate).toBe('2026-12-02');
  });
});

describe('cross-connector deduplication (YNAB -> SimpleFIN)', () => {
  it('detects overlapping YNAB transactions without dropping identical charges within SimpleFIN', () => {
    const incoming = {
      amountCents: -4782,
      postedDate: '2026-12-02',
      transactionDate: '2026-12-01',
      rawPayee: 'AMZN MKTP US*8H2K',
      cleanPayee: 'AMZN MKTP US*8H2K',
    };

    const ynabExisting = {
      connectionId: 'conn-ynab',
      amountCents: -4782,
      postedDate: '2026-12-02',
      transactionDate: '2026-12-02',
      rawPayee: 'Amazon',
      cleanPayee: 'Amazon',
    };

    const sameSimpleFinExisting = {
      ...ynabExisting,
      connectionId: 'conn-simplefin',
    };

    expect(isCrossConnectorDuplicate(incoming, ynabExisting, 'conn-simplefin')).toBe(true);
    expect(isCrossConnectorDuplicate(incoming, sameSimpleFinExisting, 'conn-simplefin')).toBe(false);
  });
});
