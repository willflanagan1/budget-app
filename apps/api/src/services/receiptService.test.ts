import { describe, expect, it } from 'vitest';
import { sanitizeReceiptEmail } from '../integrations/gmail/sanitizer.js';
import { findBestReceiptMatches } from './receiptService.js';

describe('Gmail receipt PII sanitizer', () => {
  it('strips HTML, scripts, URLs, and shipping addresses while preserving item/price lines', () => {
    const html = `
      <html><head><style>.x{color:red}</style><script>alert(1)</script></head>
      <body>
        <p>Order Confirmation #112-1234567-8901234</p>
        <p>Ship to:</p>
        <p>Jane Doe</p>
        <p>123 Main Street Apt 4B</p>
        <p>Austin, TX 78701</p>
        <p>Anker USB-C Hub 7-in-1 | $34.99</p>
        <p>Order Total: $37.88</p>
        <p>Paid with Visa ending in 4242 — https://amazon.com/track/secret</p>
      </body></html>
    `;

    const clean = sanitizeReceiptEmail(html);
    expect(clean).toContain('Anker USB-C Hub 7-in-1');
    expect(clean).toContain('$37.88');
    expect(clean).not.toContain('123 Main Street');
    expect(clean).not.toContain('78701');
    expect(clean).not.toContain('4242');
    expect(clean).not.toContain('https://amazon.com');
    expect(clean).not.toContain('alert(1)');
  });
});

describe('Amazon receipt reconciliation engine', () => {
  it('matches exact Amazon charges across a ship-date lag window and handles split shipments', () => {
    const txs = [
      {
        id: 'tx-exact',
        postedDate: '2026-12-03',
        transactionDate: '2026-12-03',
        budgetMonthLocked: false,
        amountCents: -4782,
        rawPayee: 'AMZN MKTP US*2K4L9',
        cleanPayee: 'Amazon',
        matchedReceiptId: null,
      },
      {
        id: 'tx-split',
        postedDate: '2026-12-04',
        transactionDate: '2026-12-04',
        budgetMonthLocked: false,
        amountCents: -2706, // $24.99 item + ~8.3% tax
        rawPayee: 'AMAZON.COM*9P1Q2',
        cleanPayee: 'Amazon',
        matchedReceiptId: null,
      },
      {
        id: 'tx-non-amazon',
        postedDate: '2026-12-03',
        transactionDate: '2026-12-03',
        budgetMonthLocked: false,
        amountCents: -4782,
        rawPayee: 'TRADER JOES #104',
        cleanPayee: "Trader Joe's",
        matchedReceiptId: null,
      },
      {
        id: 'tx-prime-video',
        postedDate: '2026-12-03',
        transactionDate: '2026-12-03',
        budgetMonthLocked: false,
        amountCents: -2706,
        rawPayee: 'Amazon Prime Video Channels',
        cleanPayee: 'Amazon Prime Video Channels',
        matchedReceiptId: null,
      },
    ];

    const recs = [
      {
        id: 'rec-exact',
        merchant: 'Amazon',
        orderDate: '2026-11-30', // Ordered Nov 30, posted Dec 3 (+3 days)
        totalCents: 4782,
        summary: 'USB-C Hub, Dog Treats',
        itemPricesCents: [3200, 1200],
      },
      {
        id: 'rec-split',
        merchant: 'Amazon',
        orderDate: '2026-12-02',
        totalCents: 6500,
        summary: 'Coffee Filters, Cast Iron Skillet',
        itemPricesCents: [2499, 3500],
      },
    ];

    const matches = findBestReceiptMatches(txs, recs);
    expect(matches).toEqual([
      { transactionId: 'tx-exact', receiptId: 'rec-exact', matchType: 'exact' },
      { transactionId: 'tx-split', receiptId: 'rec-split', matchType: 'split_item' },
    ]);
  });
});
