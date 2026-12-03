import { sanitizeReceiptEmail } from './sanitizer.js';
import type {
  ConnectorContext,
  RawReceiptMessage,
  ReceiptSourceConnector,
  ReceiptSyncPayload,
} from '../core/types.js';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const DEFAULT_AMAZON_GMAIL_QUERY =
  'from:amazon.com ("Order #" OR "Order Total" OR "Your Amazon.com order" OR "Ordered:" OR "refund" OR "Digital Order" OR "Prime") -subject:"Delivered:" -subject:"Out for delivery" -subject:"Arriving" newer_than:185d';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function buildGmailAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const qs = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: GMAIL_READONLY_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state: params.state,
  });
  return `${GOOGLE_AUTH_URL}?${qs.toString()}`;
}

export async function exchangeGmailAuthCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{ accessToken: string; refreshToken?: string; expiresAt: string }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };

  const expiresAt = new Date(Date.now() + ((data.expires_in ?? 3500) - 60) * 1000).toISOString();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt,
  };
}

async function refreshGmailAccessToken(params: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{ accessToken: string; expiresAt: string }> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      refresh_token: params.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Gmail token refresh failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  const expiresAt = new Date(Date.now() + ((data.expires_in ?? 3500) - 60) * 1000).toISOString();
  return { accessToken: data.access_token, expiresAt };
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageDetail {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name: string; value: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function extractBodyFromPayload(payload?: GmailMessageDetail['payload']): string {
  if (!payload) return '';

  const textParts: string[] = [];
  const htmlParts: string[] = [];

  const walk = (part: GmailMessagePart) => {
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (part.mimeType === 'text/plain') textParts.push(decoded);
      else if (part.mimeType === 'text/html') htmlParts.push(decoded);
    }
    if (part.parts) {
      for (const child of part.parts) walk(child);
    }
  };

  walk(payload);
  // Prefer text/plain if rich enough; otherwise sanitize HTML which often contains Amazon item tables
  if (htmlParts.length > 0) return htmlParts.join('\n');
  return textParts.join('\n');
}

export class GmailConnector implements ReceiptSourceConnector {
  readonly id = 'gmail';
  readonly name = 'Gmail Order Receipts (Amazon & Online)';
  readonly kind = 'receipt_source' as const;
  readonly capabilities = ['receipts.read'] as const;

  private async getValidAccessToken(ctx: ConnectorContext): Promise<{
    accessToken: string;
    updatedCredentials?: Record<string, string>;
  }> {
    const { accessToken, refreshToken, expiresAt, clientId, clientSecret } = ctx.credentials;
    if (accessToken && expiresAt && new Date(expiresAt).getTime() > Date.now() + 30_000) {
      return { accessToken };
    }
    if (!refreshToken || !clientId || !clientSecret) {
      throw new Error('Gmail OAuth refresh token missing — please re-authorize Gmail');
    }

    const refreshed = await refreshGmailAccessToken({ clientId, clientSecret, refreshToken });
    return {
      accessToken: refreshed.accessToken,
      updatedCredentials: {
        ...ctx.credentials,
        accessToken: refreshed.accessToken,
        expiresAt: refreshed.expiresAt,
      },
    };
  }

  async healthCheck(ctx: ConnectorContext): Promise<{ ok: boolean; message?: string }> {
    try {
      const { accessToken } = await this.getValidAccessToken(ctx);
      const res = await fetch(`${GMAIL_API_BASE}/profile`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        return { ok: false, message: `Gmail API error (${res.status})` };
      }
      const profile = (await res.json()) as { emailAddress?: string };
      return { ok: true, message: `Connected (${profile.emailAddress ?? 'Gmail'})` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to reach Gmail',
      };
    }
  }

  async fetchReceipts(
    ctx: ConnectorContext,
    options?: { maxMessages?: number; knownMessageIds?: Set<string> }
  ): Promise<ReceiptSyncPayload> {
    const { accessToken, updatedCredentials } = await this.getValidAccessToken(ctx);
    const query = (ctx.config.query as string | undefined) || DEFAULT_AMAZON_GMAIL_QUERY;
    const maxTotal = Math.min(options?.maxMessages ?? 350, 500);
    const known = options?.knownMessageIds;

    // 1. Paginate through Gmail messages.list until maxTotal or exhausted
    const allMessageIds: string[] = [];
    let pageToken: string | undefined;

    while (allMessageIds.length < maxTotal) {
      const pageSize = Math.min(100, maxTotal - allMessageIds.length);
      const qs = new URLSearchParams({
        q: query,
        maxResults: String(pageSize),
        ...(pageToken ? { pageToken } : {}),
      });

      const listRes = await fetch(`${GMAIL_API_BASE}/messages?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!listRes.ok) {
        const body = await listRes.text().catch(() => '');
        throw new Error(`Gmail messages.list failed (${listRes.status}): ${body}`);
      }

      const listData = (await listRes.json()) as {
        messages?: Array<{ id: string }>;
        nextPageToken?: string;
      };

      for (const ref of listData.messages ?? []) {
        allMessageIds.push(ref.id);
      }

      if (!listData.nextPageToken || !listData.messages?.length) break;
      pageToken = listData.nextPageToken;
    }

    // 2. Skip messages we have already parsed/recorded in SQLite
    const newMessageIds = known
      ? allMessageIds.filter((id) => !known.has(`gmail:${id}`))
      : allMessageIds;

    // 3. Fetch full message payloads with modest concurrency (6 at a time)
    const messages: RawReceiptMessage[] = [];
    const CONCURRENCY = 6;

    for (let i = 0; i < newMessageIds.length; i += CONCURRENCY) {
      const chunk = newMessageIds.slice(i, i + CONCURRENCY);
      const fetched = await Promise.all(
        chunk.map(async (id): Promise<RawReceiptMessage | null> => {
          const detailRes = await fetch(`${GMAIL_API_BASE}/messages/${id}?format=full`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!detailRes.ok) return null;

          const detail = (await detailRes.json()) as GmailMessageDetail;
          const headers = detail.payload?.headers ?? [];
          const getHeader = (name: string) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

          const rawBody = extractBodyFromPayload(detail.payload) || detail.snippet || '';
          const receivedMs = detail.internalDate ? Number(detail.internalDate) : Date.now();
          const receivedDate = new Date(receivedMs).toISOString().slice(0, 10);

          return {
            rawMessageId: `gmail:${detail.id}`,
            from: getHeader('From'),
            subject: getHeader('Subject'),
            receivedDate,
            sanitizedText: sanitizeReceiptEmail(rawBody),
          };
        })
      );

      for (const msg of fetched) {
        if (msg) messages.push(msg);
      }
    }

    return {
      messages,
      nextCursor: new Date().toISOString(),
      updatedCredentials,
    };
  }
}
