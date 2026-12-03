import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { FlexBucketSchema, ProposedCategorySchema, type Category, type ProposedCategory } from '@budget/shared';
import { db } from '../db/client.js';
import { connections } from '../db/schema.js';
import { connectorRegistry } from '../integrations/core/registry.js';
import type { ConnectorContext, RawReceiptMessage } from '../integrations/core/types.js';
import { decryptCredentials } from '../lib/crypto.js';

export async function getActiveAiContext(): Promise<ConnectorContext> {
  const [conn] = await db
    .select()
    .from(connections)
    .where(eq(connections.connectorId, 'gemini'));

  if (conn) {
    return {
      connectionId: conn.id,
      credentials: decryptCredentials(conn.encryptedCredentials),
      config: JSON.parse(conn.configJson || '{}') as Record<string, unknown>,
      cursor: conn.syncCursor,
    };
  }

  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey) {
    return {
      connectionId: 'env:gemini',
      credentials: { apiKey: envKey },
      config: {},
      cursor: null,
    };
  }

  throw new Error('Google Gemini is not connected yet. Add your Gemini API key in Connections.');
}

const ExtractedReceiptSchema = z.object({
  isOrderReceipt: z.boolean(),
  merchant: z.string(),
  orderId: z.string().nullable(),
  orderDate: z.string(),
  totalCents: z.number().int(),
  isRefund: z.boolean(),
  items: z.array(
    z.object({
      title: z.string(),
      quantity: z.number().int().positive(),
      unitPriceCents: z.number().int().nonnegative(),
      suggestedCategory: z.string().nullable(),
    })
  ),
});
export type ExtractedReceipt = z.infer<typeof ExtractedReceiptSchema>;

export async function extractReceiptWithAi(msg: RawReceiptMessage): Promise<ExtractedReceipt> {
  const ctx = await getActiveAiContext();
  const ai = connectorRegistry.getAiProviderConnector('gemini');

  return ai.generateStructured(ctx, {
    tier: 'fast',
    systemInstruction: [
      'You extract structured purchase receipt data from sanitized order/shipment/refund emails.',
      'Return totalCents and unitPriceCents as integer US cents (e.g. $24.99 -> 2499).',
      'If the email is promotional, a delivery photo without prices, or not an actual purchase/shipment/refund receipt, set isOrderReceipt to false.',
      'Keep item titles concise and human-readable (max ~60 chars each, removing noisy SKU codes).',
      'Use ISO YYYY-MM-DD for orderDate (fallback to the email received date if not stated).',
    ].join(' '),
    input: [
      `Email Received Date: ${msg.receivedDate}`,
      `From: ${msg.from}`,
      `Subject: ${msg.subject}`,
      '--- Body ---',
      msg.sanitizedText,
    ].join('\n'),
    jsonSchema: {
      type: 'object',
      properties: {
        isOrderReceipt: { type: 'boolean' },
        merchant: { type: 'string' },
        orderId: { type: ['string', 'null'] },
        orderDate: { type: 'string' },
        totalCents: { type: 'integer' },
        isRefund: { type: 'boolean' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              quantity: { type: 'integer' },
              unitPriceCents: { type: 'integer' },
              suggestedCategory: { type: ['string', 'null'] },
            },
            required: ['title', 'quantity', 'unitPriceCents', 'suggestedCategory'],
          },
        },
      },
      required: ['isOrderReceipt', 'merchant', 'orderId', 'orderDate', 'totalCents', 'isRefund', 'items'],
    },
    zodSchema: ExtractedReceiptSchema,
  });
}

const ProposedTaxonomyResponseSchema = z.object({
  categories: z.array(ProposedCategorySchema).min(6).max(24),
});

export async function proposeCleanCategoriesWithAi(
  merchantSummaryText: string
): Promise<ProposedCategory[]> {
  const ctx = await getActiveAiContext();
  const ai = connectorRegistry.getAiProviderConnector('gemini');

  const result = await ai.generateStructured(ctx, {
    tier: 'reasoning',
    systemInstruction: [
      'You design clean, minimal, utilitarian category lists for a personal Flex Budgeting app (NOT bloated 40-category YNAB envelopes).',
      'Create 12 to 18 clear, non-overlapping categories mapped accurately to Flex buckets:',
      '- "income": Paycheck / Income',
      '- "fixed": predictable recurring monthly bills (Rent/Mortgage, Utilities & Internet, Insurance, Subscriptions, Debt/Loans)',
      '- "savings": ALWAYS include 1–2 true wealth-building savings categories (e.g. Emergency Savings, House Fund, Investing) even if savings transfers are excluded from the spending summary.',
      '- "flex": everyday variable spending (Groceries, Dining Out, Coffee, Household & Essentials, Shopping, Health & Fitness, Transit/Gas, Entertainment, Travel, Auto Maintenance)',
      'Never create a generic "Amazon" category — Amazon purchases are enriched via Gmail receipts into real categories like Household, Electronics, Pets, or Shopping.',
      'Mark ONLY the top 2 to 3 variable Flex categories with isWatchlist: true and a realistic monthlyTargetCents (integer cents) based on the user spending summary.',
    ].join(' '),
    input: [
      'Here is a summary of the user’s recent spending by merchant and matched items:',
      merchantSummaryText,
    ].join('\n\n'),
    jsonSchema: {
      type: 'object',
      properties: {
        categories: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              groupName: { type: 'string' },
              bucket: {
                type: 'string',
                enum: ['income', 'fixed', 'savings', 'flex', 'transfer'],
              },
              isWatchlist: { type: 'boolean' },
              monthlyTargetCents: { type: ['integer', 'null'] },
              rationale: { type: 'string' },
            },
            required: ['name', 'groupName', 'bucket', 'isWatchlist', 'monthlyTargetCents', 'rationale'],
          },
        },
      },
      required: ['categories'],
    },
    zodSchema: ProposedTaxonomyResponseSchema,
  });

  return result.categories;
}

const BatchCategorizationSchema = z.object({
  assignments: z.array(
    z.object({
      transactionId: z.string(),
      categoryName: z.string(),
      cleanPayee: z.string(),
      confidence: z.number().min(0).max(1),
    })
  ),
});

export interface CategorizationCandidate {
  id: string;
  date: string;
  amountCents: number;
  rawPayee: string;
  cleanPayee: string;
  memo: string | null;
  receiptSummary: string | null;
}

export async function categorizeBatchWithAi(
  candidates: CategorizationCandidate[],
  availableCategories: Category[]
) {
  const ctx = await getActiveAiContext();
  const ai = connectorRegistry.getAiProviderConnector('gemini');

  const categoryGuide = availableCategories
    .map((c) => `- "${c.name}" (${c.bucket})`)
    .join('\n');

  const txLines = candidates.map((tx) => ({
    transactionId: tx.id,
    date: tx.date,
    amountDollars: (tx.amountCents / 100).toFixed(2),
    rawPayee: tx.rawPayee,
    memo: tx.memo ?? undefined,
    matchedReceiptItems: tx.receiptSummary ?? undefined,
  }));

  const result = await ai.generateStructured(ctx, {
    tier: 'fast',
    systemInstruction: [
      'You categorize personal finance transactions into the exact categoryName from the provided list.',
      'Rules:',
      '1. Use matchedReceiptItems when present (e.g. Amazon charge with "Paper Towels, Dish Soap" -> Household).',
      '2. Positive amounts (inflows) from employers/payroll -> Income category; refunds from merchants -> the same expense category as the merchant.',
      '3. Clean up ugly bank strings for cleanPayee (e.g. "SQ *BLUE BOTTLE #04" -> "Blue Bottle Coffee", "AMZN MKTP US*7K2Q" -> "Amazon").',
      '4. Be honest with confidence (0.0 to 1.0): use < 0.72 if the merchant is ambiguous or an unmatched Amazon charge.',
      '5. Always return every transactionId from the input.',
    ].join(' '),
    input: [
      'Allowed Categories:',
      categoryGuide,
      '',
      'Transactions to categorize (JSON):',
      JSON.stringify(txLines),
    ].join('\n'),
    jsonSchema: {
      type: 'object',
      properties: {
        assignments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              transactionId: { type: 'string' },
              categoryName: { type: 'string' },
              cleanPayee: { type: 'string' },
              confidence: { type: 'number' },
            },
            required: ['transactionId', 'categoryName', 'cleanPayee', 'confidence'],
          },
        },
      },
      required: ['assignments'],
    },
    zodSchema: BatchCategorizationSchema,
  });

  // Validate FlexBucketSchema import usage stays clean
  void FlexBucketSchema;
  return result.assignments;
}
