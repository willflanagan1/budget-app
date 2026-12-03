import type { FlexBucket } from '@budget/shared';
import type { z } from 'zod';

export type ConnectorCapability =
  | 'accounts.read'
  | 'transactions.read'
  | 'categories.read'
  | 'receipts.read'
  | 'ai.structured'
  | 'ai.chat';

export type ConnectorKind = 'bank_sync' | 'receipt_source' | 'ai_provider';

export interface ConnectorContext<TConfig = Record<string, unknown>> {
  connectionId: string;
  credentials: Record<string, string>;
  config: TConfig;
  cursor: string | null;
}

export interface ExternalAccount {
  externalId: string;
  name: string;
  type: string;
  balanceCents: number;
  isClosed: boolean;
}

export interface ExternalCategory {
  externalId: string;
  name: string;
  groupName: string | null;
  suggestedBucket: FlexBucket;
}

export interface ExternalTransaction {
  externalId: string;
  accountExternalId: string;
  /** Official posted/cleared date (YYYY-MM-DD) */
  postedDate: string;
  /** Actual purchase/authorized date if known; falls back to postedDate */
  transactionDate: string;
  /** Signed integer cents: negative = outflow, positive = inflow */
  amountCents: number;
  rawPayee: string;
  cleanPayee: string;
  memo: string | null;
  categoryExternalId: string | null;
  isPending: boolean;
  isTransfer: boolean;
  isDeleted?: boolean;
}

export interface BankSyncPayload {
  accounts: ExternalAccount[];
  categories: ExternalCategory[];
  transactions: ExternalTransaction[];
  nextCursor: string | null;
}

export interface RawReceiptMessage {
  rawMessageId: string;
  from: string;
  subject: string;
  receivedDate: string; // YYYY-MM-DD
  sanitizedText: string;
}

export interface ReceiptSyncPayload {
  messages: RawReceiptMessage[];
  nextCursor: string | null;
  /** Updated credentials if OAuth token refreshed during sync */
  updatedCredentials?: Record<string, string>;
}

export type AiModelTier = 'fast' | 'reasoning';

export interface StructuredGenerationRequest<T> {
  tier: AiModelTier;
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: z.ZodType<T, z.ZodTypeDef, unknown>;
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolLoopRequest {
  tier: AiModelTier;
  systemInstruction: string;
  userPrompt: string;
  tools: AiToolDefinition[];
  maxRounds?: number;
}

export interface ToolLoopResult {
  text: string;
  toolsUsed: string[];
}

export interface Connector {
  readonly id: string;
  readonly name: string;
  readonly kind: ConnectorKind;
  readonly capabilities: readonly ConnectorCapability[];
  healthCheck(ctx: ConnectorContext): Promise<{ ok: boolean; message?: string }>;
}

export interface BankSyncConnector extends Connector {
  readonly kind: 'bank_sync';
  sync(ctx: ConnectorContext): Promise<BankSyncPayload>;
}

export interface ReceiptSourceConnector extends Connector {
  readonly kind: 'receipt_source';
  fetchReceipts(
    ctx: ConnectorContext,
    options?: { maxMessages?: number; knownMessageIds?: Set<string> }
  ): Promise<ReceiptSyncPayload>;
}

export interface AiProviderConnector extends Connector {
  readonly kind: 'ai_provider';
  generateStructured<T>(ctx: ConnectorContext, req: StructuredGenerationRequest<T>): Promise<T>;
  runToolLoop(ctx: ConnectorContext, req: ToolLoopRequest): Promise<ToolLoopResult>;
}
