import { parseDollarsToCents } from '@budget/shared';
import type {
  BankSyncConnector,
  BankSyncPayload,
  ConnectorContext,
  ExternalAccount,
  ExternalTransaction,
} from '../core/types.js';

interface SimpleFinTransaction {
  id: string;
  posted: number;
  amount: string;
  description: string;
  payee?: string;
  memo?: string;
  transacted_at?: number;
  pending?: boolean;
}

interface SimpleFinAccount {
  id: string;
  name: string;
  currency?: string;
  balance: string;
  'available-balance'?: string;
  'balance-date'?: number;
  org?: {
    domain?: string;
    name?: string;
    'sfin-url'?: string;
  };
  transactions?: SimpleFinTransaction[];
}

interface SimpleFinResponse {
  errors?: string[];
  accounts: SimpleFinAccount[];
}

function unixSecondsToIsoDate(epochSec?: number): string | null {
  if (!epochSec || !Number.isFinite(epochSec) || epochSec <= 0) return null;
  return new Date(epochSec * 1000).toISOString().slice(0, 10);
}

/**
 * Decodes a SimpleFIN Base64 Setup Token and performs the one-time POST claim
 * to obtain the permanent Access URL (with embedded HTTP Basic Auth credentials).
 * If the user passes an already-claimed https:// Access URL containing credentials, returns it as-is.
 */
export async function claimSimpleFinToken(setupTokenOrAccessUrl: string): Promise<string> {
  const trimmed = setupTokenOrAccessUrl.trim();

  // Already-claimed Access URL (contains username:password@)
  if (trimmed.startsWith('https://') && trimmed.includes('@')) {
    const parsed = new URL(trimmed);
    if (!parsed.username && !parsed.password) {
      throw new Error('Access URL must include Basic Auth credentials');
    }
    return trimmed;
  }

  let claimUrl: string;
  if (trimmed.startsWith('https://')) {
    claimUrl = trimmed;
  } else {
    try {
      claimUrl = Buffer.from(trimmed, 'base64').toString('utf8').trim();
    } catch {
      throw new Error('Invalid SimpleFIN Setup Token (not valid Base64)');
    }
  }

  let parsedClaim: URL;
  try {
    parsedClaim = new URL(claimUrl);
  } catch {
    throw new Error('Decoded SimpleFIN Setup Token is not a valid URL');
  }

  if (parsedClaim.protocol !== 'https:') {
    throw new Error('SimpleFIN Claim URL must use HTTPS');
  }

  const res = await fetch(claimUrl, {
    method: 'POST',
    headers: { 'Content-Length': '0' },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `SimpleFIN token claim failed (${res.status}). Tokens are single-use—generate a fresh Setup Token in SimpleFIN Bridge. ${body}`
    );
  }

  const accessUrl = (await res.text()).trim();
  if (!accessUrl.startsWith('https://')) {
    throw new Error('SimpleFIN did not return a valid Access URL');
  }

  return accessUrl;
}

/**
 * Node's native fetch() rejects embedded user:pass@ in URLs.
 * Split credentials into a proper Authorization: Basic header.
 */
async function simpleFinFetch(accessUrl: string, query?: Record<string, string>): Promise<SimpleFinResponse> {
  const parsed = new URL(accessUrl);
  const username = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  parsed.username = '';
  parsed.password = '';

  const basePath = parsed.pathname.replace(/\/$/, '');
  parsed.pathname = `${basePath}/accounts`;

  if (query) {
    for (const [k, v] of Object.entries(query)) {
      parsed.searchParams.set(k, v);
    }
  }

  const basicAuth = Buffer.from(`${username}:${password}`).toString('base64');

  const res = await fetch(parsed.toString(), {
    headers: {
      Authorization: `Basic ${basicAuth}`,
      Accept: 'application/json',
    },
  });

  if (res.status === 403) {
    throw new Error('SimpleFIN Access URL was revoked or invalid (403). Please reconnect with a new Setup Token.');
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`SimpleFIN API error (${res.status}): ${body || res.statusText}`);
  }

  return (await res.json()) as SimpleFinResponse;
}

function inferAccountType(name: string, balanceCents: number): string {
  const lower = name.toLowerCase();
  if (lower.includes('credit') || lower.includes('card') || lower.includes('visa') || lower.includes('amex') || lower.includes('sapphire') || lower.includes('mastercard')) {
    return 'creditCard';
  }
  if (lower.includes('saving') || lower.includes('hysa') || lower.includes('reserve')) {
    return 'savings';
  }
  if (
    lower.includes('invest') ||
    lower.includes('401k') ||
    lower.includes('ira') ||
    lower.includes('brokerage') ||
    lower.includes('robinhood') ||
    lower.includes('crypto') ||
    lower.includes('individual')
  ) {
    return 'investment';
  }
  if (lower.includes('loan') || lower.includes('mortgage')) {
    return 'loan';
  }
  if (balanceCents < 0) return 'creditCard';
  return 'checking';
}

export function normalizeSimpleFinPayload(
  data: SimpleFinResponse,
  todayIso: string = new Date().toISOString().slice(0, 10)
): BankSyncPayload {
  const accounts: ExternalAccount[] = [];
  const transactions: ExternalTransaction[] = [];

  for (const acc of data.accounts ?? []) {
    const balanceCents = parseDollarsToCents(acc.balance || '0');
    const orgPrefix = acc.org?.name && !acc.name.toLowerCase().includes(acc.org.name.toLowerCase())
      ? `${acc.org.name} · `
      : '';

    const accountType = inferAccountType(acc.name, balanceCents);
    accounts.push({
      externalId: `simplefin:${acc.id}`,
      name: `${orgPrefix}${acc.name}`,
      type: accountType,
      balanceCents,
      isClosed: false,
    });

    // Track investment account balances, but skip internal stock/crypto trade noise in the spending ledger.
    // Money moving from checking -> brokerage is tracked cleanly on the checking account side as Savings/Investing.
    if (accountType === 'investment') {
      continue;
    }

    for (const tx of acc.transactions ?? []) {
      const amountCents = parseDollarsToCents(tx.amount || '0');
      const postedDate =
        unixSecondsToIsoDate(tx.posted) ??
        unixSecondsToIsoDate(tx.transacted_at) ??
        todayIso;
      // Preserve real purchase date (transacted_at) separately from bank settlement date (posted)!
      const transactionDate = unixSecondsToIsoDate(tx.transacted_at) ?? postedDate;
      const isPending = Boolean(tx.pending || !tx.posted || tx.posted === 0);

      const rawPayee = (tx.payee || tx.description || 'Unknown Payee').trim();
      const memo =
        tx.memo?.trim() ||
        (tx.payee && tx.description && tx.description.trim() !== tx.payee.trim()
          ? tx.description.trim()
          : null);

      transactions.push({
        externalId: `simplefin:${acc.id}:${tx.id}`,
        accountExternalId: `simplefin:${acc.id}`,
        postedDate,
        transactionDate,
        amountCents,
        rawPayee,
        cleanPayee: rawPayee,
        memo,
        categoryExternalId: null,
        isPending,
        isTransfer: false,
      });
    }
  }

  return {
    accounts,
    categories: [],
    transactions,
    nextCursor: String(Math.floor(Date.now() / 1000)),
  };
}

export class SimpleFinConnector implements BankSyncConnector {
  readonly id = 'simplefin';
  readonly name = 'SimpleFIN Direct Bank Sync';
  readonly kind = 'bank_sync' as const;
  readonly capabilities = ['accounts.read', 'transactions.read'] as const;

  async healthCheck(ctx: ConnectorContext): Promise<{ ok: boolean; message?: string }> {
    const accessUrl = ctx.credentials.accessUrl;
    if (!accessUrl) return { ok: false, message: 'Missing SimpleFIN Access URL' };
    try {
      const data = await simpleFinFetch(accessUrl, { 'balances-only': '1' });
      const warning = data.errors?.length ? ` (${data.errors.length} bank warning)` : '';
      return {
        ok: true,
        message: `Connected (${data.accounts.length} account(s))${warning}`,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to reach SimpleFIN',
      };
    }
  }

  async sync(ctx: ConnectorContext): Promise<BankSyncPayload> {
    const accessUrl = ctx.credentials.accessUrl;
    if (!accessUrl) {
      throw new Error('SimpleFIN Access URL is missing from credentials');
    }

    let startEpochSec: number;
    if (ctx.cursor && Number.isFinite(Number(ctx.cursor))) {
      // Look back 14 days before last sync to capture pending -> cleared updates cleanly
      startEpochSec = Math.max(Number(ctx.cursor) - 14 * 86_400, 0);
    } else if (typeof ctx.config.sinceDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ctx.config.sinceDate)) {
      startEpochSec = Math.floor(Date.parse(`${ctx.config.sinceDate}T00:00:00Z`) / 1000);
    } else {
      // Default to last 30 days on first connect
      startEpochSec = Math.floor((Date.now() - 30 * 86_400_000) / 1000);
    }

    const data = await simpleFinFetch(accessUrl, {
      'start-date': String(startEpochSec),
      pending: '1',
    });

    return normalizeSimpleFinPayload(data);
  }
}
