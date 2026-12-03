import { createHash } from 'node:crypto';
import { parseDollarsToCents } from '@budget/shared';
import type { ExternalTransaction } from '../core/types.js';

/**
 * Minimal RFC-4180 CSV parser supporting quoted fields, escaped double-quotes (""),
 * embedded commas, and CRLF/LF line endings.
 */
export function parseCsvRows(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM if present
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

export function normalizeAppleCardDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const mdy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const mm = mdy[1]!.padStart(2, '0');
    const dd = mdy[2]!.padStart(2, '0');
    const yyyy = mdy[3]!;
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export interface ParsedAppleCardCsv {
  transactions: ExternalTransaction[];
  skippedRows: number;
}

/**
 * Parses an Apple Card CSV statement exported from Apple Wallet or card.apple.com.
 *
 * Expected headers (case-insensitive):
 * Transaction Date, Clearing Date, Description, Merchant, Category, Type, Amount (USD) [, Purchased By]
 *
 * Sign convention:
 * Apple Card exports Purchases as POSITIVE numbers and Payments/Credits as NEGATIVE numbers.
 * We negate Amount (USD) into our ledger's standard convention (negative = outflow, positive = inflow).
 */
export function parseAppleCardCsv(csvText: string): ParsedAppleCardCsv {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV file appears empty or missing transaction rows');
  }

  const headerRow = rows[0]!.map((h) => h.toLowerCase().trim());
  const col = (candidates: string[]) =>
    headerRow.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const txDateIdx = col(['transaction date']);
  const clearingDateIdx = col(['clearing date']);
  const descIdx = col(['description']);
  const merchantIdx = col(['merchant']);
  const typeIdx = col(['type']);
  const amountIdx = col(['amount (usd)', 'amount']);
  const purchasedByIdx = col(['purchased by']);

  if (txDateIdx === -1 || amountIdx === -1) {
    throw new Error(
      'Unrecognized CSV format — expected Apple Card columns "Transaction Date" and "Amount (USD)"'
    );
  }

  const transactions: ExternalTransaction[] = [];
  const occurrenceCounter = new Map<string, number>();
  let skippedRows = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i]!;
    const rawTxDate = r[txDateIdx] ?? '';
    const rawClearingDate = clearingDateIdx !== -1 ? r[clearingDateIdx] ?? '' : '';
    const rawAmount = r[amountIdx] ?? '';

    const transactionDate = normalizeAppleCardDate(rawTxDate);
    if (!transactionDate || !rawAmount) {
      skippedRows += 1;
      continue;
    }

    const postedDate = normalizeAppleCardDate(rawClearingDate) ?? transactionDate;

    let rawCents: number;
    try {
      rawCents = parseDollarsToCents(rawAmount);
    } catch {
      skippedRows += 1;
      continue;
    }

    // Invert Apple Card sign: Purchases (+) -> negative outflow; Credits/Payments (-) -> positive inflow
    const amountCents = -rawCents;

    const description = descIdx !== -1 ? r[descIdx] ?? '' : '';
    const merchant = merchantIdx !== -1 ? r[merchantIdx] ?? '' : '';
    const type = (typeIdx !== -1 ? r[typeIdx] ?? '' : '').toLowerCase();
    const purchasedBy = purchasedByIdx !== -1 ? r[purchasedByIdx] ?? '' : '';

    const rawPayee = description || merchant || 'Apple Card';
    const cleanPayee = merchant || description || 'Apple Card';
    const isTransfer = type === 'payment';

    const memoParts: string[] = [];
    if (description && merchant && description.toLowerCase() !== merchant.toLowerCase()) {
      memoParts.push(description);
    }
    if (purchasedBy) {
      memoParts.push(`Purchased by ${purchasedBy}`);
    }

    // Stable deterministic externalId supporting multiple identical charges on the same day
    const baseKey = `${transactionDate}|${postedDate}|${amountCents}|${rawPayee}`;
    const occurrence = (occurrenceCounter.get(baseKey) ?? 0) + 1;
    occurrenceCounter.set(baseKey, occurrence);

    const hash = createHash('sha256')
      .update(`${baseKey}|#${occurrence}`)
      .digest('hex')
      .slice(0, 20);

    transactions.push({
      externalId: `applecard:${hash}`,
      accountExternalId: 'applecard:primary',
      postedDate,
      transactionDate,
      amountCents,
      rawPayee,
      cleanPayee,
      memo: memoParts.length > 0 ? memoParts.join(' · ') : null,
      categoryExternalId: null,
      isPending: false,
      isTransfer,
    });
  }

  return { transactions, skippedRows };
}
