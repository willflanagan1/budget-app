import { describe, expect, it } from 'vitest';
import { parseAppleCardCsv } from './parser.js';

describe('Apple Card CSV parser', () => {
  it('parses purchases, refunds, payments, quoted commas, and dual transaction/clearing dates', () => {
    const sampleCsv = [
      'Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By',
      '11/30/2026,12/02/2026,"WHOLE FOODS MKT #104, AUSTIN TX","Whole Foods Market","Grocery","Purchase",118.40,"Will"',
      '11/28/2026,11/28/2026,"ACH DEPOSIT INTERNET TRANSFER","Ach Deposit","Payment","Payment",-1240.50,"Will"',
      '11/25/2026,11/26/2026,"AMZN MKTP US*1A2B3C","Amazon","Shopping","Credit",-24.99,"Will"',
      // Identical coffee twice on the same day should get distinct externalIds
      '11/25/2026,11/25/2026,"BLUE BOTTLE COFFEE","Blue Bottle","Food","Purchase",6.50,"Will"',
      '11/25/2026,11/25/2026,"BLUE BOTTLE COFFEE","Blue Bottle","Food","Purchase",6.50,"Will"',
    ].join('\n');

    const { transactions, skippedRows } = parseAppleCardCsv(sampleCsv);
    expect(skippedRows).toBe(0);
    expect(transactions).toHaveLength(5);

    // Purchase: positive in Apple CSV -> negative outflow cents; preserves Nov 30 vs Dec 2!
    expect(transactions[0]?.transactionDate).toBe('2026-11-30');
    expect(transactions[0]?.postedDate).toBe('2026-12-02');
    expect(transactions[0]?.amountCents).toBe(-11840);
    expect(transactions[0]?.cleanPayee).toBe('Whole Foods Market');
    expect(transactions[0]?.isTransfer).toBe(false);

    // Payment: negative in Apple CSV -> positive inflow cents & flagged as transfer
    expect(transactions[1]?.amountCents).toBe(124050);
    expect(transactions[1]?.isTransfer).toBe(true);

    // Refund/Credit: negative in Apple CSV -> positive inflow cents & NOT a transfer
    expect(transactions[2]?.amountCents).toBe(2499);
    expect(transactions[2]?.isTransfer).toBe(false);

    // Duplicate coffees on same day get unique externalIds
    expect(transactions[3]?.externalId).not.toBe(transactions[4]?.externalId);
  });
});
