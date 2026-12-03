import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { formatCents, type AiBriefing, type BriefingCallout, type InsightsOverview } from '@budget/shared';
import { db } from '../../db/client.js';
import { insightsCache } from '../../db/schema.js';
import { connectorRegistry } from '../../integrations/core/registry.js';
import { getActiveAiContext } from '../aiService.js';
import { getAllCategories, getHydratedTransactions, getMultiMonthTrends } from '../budgetService.js';
import {
  computeRolling30DayComparison,
  detectRecurringCharges,
  isoDaysAgo,
} from './analytics.js';

const BriefingResponseSchema = z.object({
  headline: z.string().min(10).max(240),
  callouts: z
    .array(
      z.object({
        severity: z.enum(['positive', 'info', 'attention']),
        title: z.string().min(3).max(80),
        detail: z.string().min(10).max(320),
        categoryName: z.string().nullable(),
        searchQuery: z.string().nullable(),
      })
    )
    .min(2)
    .max(4),
});

export async function getCachedBriefing(budgetMonth: string): Promise<AiBriefing | null> {
  const [row] = await db
    .select()
    .from(insightsCache)
    .where(eq(insightsCache.budgetMonth, budgetMonth));

  if (!row) return null;

  try {
    const callouts = JSON.parse(row.calloutsJson) as BriefingCallout[];
    return {
      budgetMonth: row.budgetMonth,
      generatedAt: row.generatedAt,
      headline: row.headline,
      callouts,
    };
  } catch {
    return null;
  }
}

export async function getInsightsOverview(anchorMonth: string): Promise<InsightsOverview> {
  const [allCategories, allTxs, briefing] = await Promise.all([
    getAllCategories(),
    getHydratedTransactions(),
    getCachedBriefing(anchorMonth),
  ]);

  const { rolling30FlexCents, prior30FlexCents, rollingDeltas } = computeRolling30DayComparison(
    allTxs,
    allCategories
  );
  const recurringCharges = detectRecurringCharges(allTxs);
  const totalMonthlyRecurringCents = recurringCharges.reduce(
    (sum, r) => sum + r.estimatedMonthlyCents,
    0
  );

  return {
    anchorMonth,
    rolling30FlexCents,
    prior30FlexCents,
    rollingDeltas,
    recurringCharges,
    totalMonthlyRecurringCents,
    briefing,
  };
}

export async function generateMonthlyBriefing(anchorMonth: string): Promise<AiBriefing> {
  const [ctx, allCategories, allTxs, trendsData] = await Promise.all([
    getActiveAiContext(),
    getAllCategories(),
    getHydratedTransactions(),
    getMultiMonthTrends(anchorMonth, 3),
  ]);

  const { rolling30FlexCents, prior30FlexCents, rollingDeltas } = computeRolling30DayComparison(
    allTxs,
    allCategories
  );
  const recurring = detectRecurringCharges(allTxs);

  const last30Start = isoDaysAgo(29);
  const largeFlexItems = allTxs
    .filter(
      (t) =>
        !t.isTransfer &&
        t.transactionDate >= last30Start &&
        t.categoryBucket === 'flex' &&
        t.amountCents <= -12000
    )
    .sort((a, b) => a.amountCents - b.amountCents)
    .slice(0, 12)
    .map((t) => ({
      date: t.transactionDate,
      merchant: t.cleanPayee,
      amount: formatCents(-t.amountCents),
      category: t.categoryName ?? 'Uncategorized',
      matchedItems: t.receiptSummary ?? undefined,
    }));

  const payload = {
    anchorMonth,
    rolling30DayFlex: {
      last30Days: formatCents(rolling30FlexCents),
      prior30Days: formatCents(prior30FlexCents),
      delta: formatCents(rolling30FlexCents - prior30FlexCents, { showSign: true }),
    },
    biggestCategoryShiftsLast30Days: rollingDeltas.slice(0, 10).map((d) => ({
      category: d.categoryName,
      bucket: d.bucket,
      last30Days: formatCents(d.last30DaysCents),
      prior30Days: formatCents(d.prior30DaysCents),
      deltaPercent: d.deltaPercent,
    })),
    recurringPriceChanges: recurring
      .filter((r) => r.priceChangePercent !== null)
      .slice(0, 6)
      .map((r) => ({
        merchant: r.merchant,
        latestAmount: formatCents(r.latestAmountCents),
        changePercent: r.priceChangePercent,
      })),
    recurringTotalPerMonth: formatCents(
      recurring.reduce((s, r) => s + r.estimatedMonthlyCents, 0)
    ),
    topLargeFlexPurchasesLast30Days: largeFlexItems,
    threeMonthCategoryAverages: trendsData.trends.slice(0, 12).map((t) => ({
      category: t.categoryName,
      bucket: t.bucket,
      threeMonthAvg: formatCents(t.averageCents),
    })),
  };

  const ai = connectorRegistry.getAiProviderConnector('gemini');
  const generated = await ai.generateStructured(ctx, {
    tier: 'reasoning',
    systemInstruction: [
      'You are a sharp, calm, utilitarian personal finance analyst.',
      'Write a concise, data-backed spending briefing based ONLY on the exact pre-computed figures provided.',
      'Rules:',
      '- Never invent numbers or generic platitudes ("consider making coffee at home" or "budgeting is important").',
      '- Cite exact dollar figures, percentages, merchants, and matched Amazon items from the payload.',
      '- Return 3 to 4 genuinely useful callouts (wins, notable category shifts, large Flex drivers, or recurring price hikes).',
      '- Set categoryName to the exact category name when a callout maps to a category (else null), or searchQuery to a short merchant keyword (else null) so the user can click straight to those transactions.',
    ].join(' '),
    input: JSON.stringify(payload, null, 2),
    jsonSchema: {
      type: 'object',
      properties: {
        headline: { type: 'string' },
        callouts: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              severity: { type: 'string', enum: ['positive', 'info', 'attention'] },
              title: { type: 'string' },
              detail: { type: 'string' },
              categoryName: { type: ['string', 'null'] },
              searchQuery: { type: ['string', 'null'] },
            },
            required: ['severity', 'title', 'detail', 'categoryName', 'searchQuery'],
          },
        },
      },
      required: ['headline', 'callouts'],
    },
    zodSchema: BriefingResponseSchema,
  });

  const catByName = new Map(allCategories.map((c) => [c.name.toLowerCase(), c]));
  const callouts: BriefingCallout[] = generated.callouts.map((c) => ({
    severity: c.severity,
    title: c.title,
    detail: c.detail,
    categoryId: c.categoryName ? catByName.get(c.categoryName.toLowerCase())?.id ?? null : null,
    searchQuery: c.searchQuery,
  }));

  const generatedAt = new Date().toISOString();
  await db
    .insert(insightsCache)
    .values({
      budgetMonth: anchorMonth,
      headline: generated.headline,
      calloutsJson: JSON.stringify(callouts),
      generatedAt,
    })
    .onConflictDoUpdate({
      target: insightsCache.budgetMonth,
      set: {
        headline: generated.headline,
        calloutsJson: JSON.stringify(callouts),
        generatedAt,
      },
    });

  return {
    budgetMonth: anchorMonth,
    generatedAt,
    headline: generated.headline,
    callouts,
  };
}
