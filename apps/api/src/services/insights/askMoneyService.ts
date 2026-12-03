import {
  resolveTransactionBucket,
  type AskMoneyResponse,
  type Transaction,
} from '@budget/shared';
import { connectorRegistry } from '../../integrations/core/registry.js';
import { getActiveAiContext } from '../aiService.js';
import { getHydratedTransactions } from '../budgetService.js';
import { detectRecurringCharges, isoDaysAgo } from './analytics.js';

/**
 * Natural-language "Ask Your Money" powered by Gemini 4 Hydrogen + deterministic read-only DB tools.
 */
export async function askYourMoney(question: string): Promise<AskMoneyResponse> {
  const [ctx, allTxs] = await Promise.all([getActiveAiContext(), getHydratedTransactions()]);

  const citedMap = new Map<string, AskMoneyResponse['citedTransactions'][number]>();
  const addCited = (txs: Transaction[]) => {
    for (const t of txs.slice(0, 8)) {
      if (citedMap.size >= 12) break;
      citedMap.set(t.id, {
        id: t.id,
        date: t.transactionDate,
        cleanPayee: t.cleanPayee,
        amountCents: t.amountCents,
        categoryName: t.categoryName ?? null,
        receiptSummary: t.receiptSummary ?? null,
      });
    }
  };

  const todayIso = isoDaysAgo(0);
  const ai = connectorRegistry.getAiProviderConnector('gemini');

  const result = await ai.runToolLoop(ctx, {
    tier: 'reasoning',
    systemInstruction: [
      `You are a calm, precise personal finance assistant answering questions about the user's real transaction ledger. Today's date is ${todayIso}.`,
      'ALWAYS use the provided read-only tools to compute totals and inspect transactions before answering—never guess or estimate dollar amounts.',
      'Be concise, direct, and utilitarian. Format dollar amounts cleanly (e.g. $142.50). Mention matched Amazon item names whenever relevant.',
    ].join(' '),
    userPrompt: question,
    tools: [
      {
        name: 'search_transactions',
        description:
          'Search transactions by merchant, memo, category, matched Amazon receipt item text, date range, or dollar range. Returns exact deterministic total and matching rows.',
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description:
                'Optional substring to match against merchant, raw payee, memo, or matched Amazon receipt items',
            },
            categoryName: { type: 'string', description: 'Optional category name filter' },
            bucket: {
              type: 'string',
              enum: ['flex', 'fixed', 'savings', 'income'],
              description: 'Optional bucket filter',
            },
            flow: {
              type: 'string',
              enum: ['outflow', 'inflow', 'all'],
              description:
                'Use "outflow" for charges/spending/expenses, "inflow" for paychecks/income, or "all".',
            },
            startDate: { type: 'string', description: 'Optional inclusive start date YYYY-MM-DD' },
            endDate: { type: 'string', description: 'Optional inclusive end date YYYY-MM-DD' },
            limit: { type: 'integer', description: 'Max rows to return (default 20, max 50)' },
          },
        },
        execute: async (args) => {
          const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
          const catName =
            typeof args.categoryName === 'string' ? args.categoryName.trim().toLowerCase() : '';
          const bucket = typeof args.bucket === 'string' ? args.bucket : '';
          const flow = typeof args.flow === 'string' ? args.flow : 'all';
          const startDate = typeof args.startDate === 'string' ? args.startDate : '';
          const endDate = typeof args.endDate === 'string' ? args.endDate : '';
          const limit = Math.min(Math.max(Number(args.limit || 20), 1), 50);

          const matched = allTxs.filter((t) => {
            if (t.isTransfer || t.categoryBucket === 'transfer') return false;
            if (flow === 'outflow' && t.amountCents >= 0) return false;
            if (flow === 'inflow' && t.amountCents <= 0) return false;
            if (startDate && t.transactionDate < startDate) return false;
            if (endDate && t.transactionDate > endDate) return false;
            if (bucket && t.categoryBucket !== bucket) return false;
            if (catName && !(t.categoryName ?? '').toLowerCase().includes(catName)) return false;
            if (q) {
              const hay =
                `${t.cleanPayee} ${t.rawPayee} ${t.memo ?? ''} ${t.receiptSummary ?? ''} ${t.categoryName ?? ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

          const totalOutflowCents = matched
            .filter((t) => t.amountCents < 0)
            .reduce((s, t) => s + -t.amountCents, 0);
          const totalInflowCents = matched
            .filter((t) => t.amountCents > 0)
            .reduce((s, t) => s + t.amountCents, 0);

          addCited(matched);

          return {
            matchCount: matched.length,
            totalSpentDollars: Number((totalOutflowCents / 100).toFixed(2)),
            totalInflowDollars: Number((totalInflowCents / 100).toFixed(2)),
            netSpentDollars: Number(((totalOutflowCents - totalInflowCents) / 100).toFixed(2)),
            sampleRows: matched.slice(0, limit).map((t) => ({
              date: t.transactionDate,
              merchant: t.cleanPayee,
              amountDollars: Number((t.amountCents / 100).toFixed(2)),
              category: t.categoryName ?? 'Uncategorized',
              bucket: t.categoryBucket ?? 'flex',
              matchedItems: t.receiptSummary ?? undefined,
            })),
          };
        },
      },
      {
        name: 'get_spending_by_category',
        description:
          'Returns exact deterministic spending totals grouped by category for a date range.',
        parameters: {
          type: 'object',
          properties: {
            startDate: { type: 'string', description: 'Inclusive start date YYYY-MM-DD' },
            endDate: { type: 'string', description: 'Inclusive end date YYYY-MM-DD' },
            bucket: { type: 'string', enum: ['flex', 'fixed', 'savings', 'all'] },
          },
          required: ['startDate', 'endDate'],
        },
        execute: async (args) => {
          const startDate = String(args.startDate ?? isoDaysAgo(30));
          const endDate = String(args.endDate ?? todayIso);
          const bucketFilter = typeof args.bucket === 'string' ? args.bucket : 'all';

          const totals = new Map<
            string,
            { category: string; bucket: string; cents: number; count: number }
          >();
          let grandTotalCents = 0;

          for (const t of allTxs) {
            if (t.isTransfer) continue;
            if (t.transactionDate < startDate || t.transactionDate > endDate) continue;
            const bucket = resolveTransactionBucket(t.categoryBucket, t.amountCents);
            if (bucket === 'income' || bucket === 'transfer') continue;
            if (bucketFilter !== 'all' && bucket !== bucketFilter) continue;

            const outflow = -t.amountCents;
            grandTotalCents += outflow;
            const name = t.categoryName ?? 'Uncategorized';
            const prev = totals.get(name) ?? { category: name, bucket, cents: 0, count: 0 };
            prev.cents += outflow;
            prev.count += 1;
            totals.set(name, prev);
          }

          return {
            startDate,
            endDate,
            totalDollars: Number((grandTotalCents / 100).toFixed(2)),
            categories: Array.from(totals.values())
              .sort((a, b) => b.cents - a.cents)
              .map((c) => ({
                category: c.category,
                bucket: c.bucket,
                totalDollars: Number((c.cents / 100).toFixed(2)),
                transactionCount: c.count,
              })),
          };
        },
      },
      {
        name: 'get_monthly_summary',
        description:
          'Returns monthly totals (Income, Fixed, Savings, Flex) across recent calendar months.',
        parameters: {
          type: 'object',
          properties: {
            months: { type: 'integer', description: 'Number of recent months (default 6)' },
          },
        },
        execute: async (args) => {
          const limit = Math.min(Math.max(Number(args.months || 6), 1), 12);
          const byMonth = new Map<
            string,
            { month: string; income: number; fixed: number; savings: number; flex: number }
          >();

          for (const t of allTxs) {
            if (t.isTransfer) continue;
            const b = resolveTransactionBucket(t.categoryBucket, t.amountCents);
            if (b === 'transfer') continue;
            const entry = byMonth.get(t.budgetMonth) ?? {
              month: t.budgetMonth,
              income: 0,
              fixed: 0,
              savings: 0,
              flex: 0,
            };
            if (b === 'income' && t.amountCents > 0) entry.income += t.amountCents;
            else if (b === 'fixed') entry.fixed += -t.amountCents;
            else if (b === 'savings') entry.savings += -t.amountCents;
            else if (b === 'flex') entry.flex += -t.amountCents;
            byMonth.set(t.budgetMonth, entry);
          }

          return Array.from(byMonth.values())
            .sort((a, b) => b.month.localeCompare(a.month))
            .slice(0, limit)
            .map((m) => ({
              month: m.month,
              incomeDollars: Number((m.income / 100).toFixed(2)),
              fixedDollars: Number((m.fixed / 100).toFixed(2)),
              savingsDollars: Number((m.savings / 100).toFixed(2)),
              flexDollars: Number((m.flex / 100).toFixed(2)),
            }));
        },
      },
      {
        name: 'get_recurring_charges',
        description:
          'Returns all detected recurring bills/subscriptions, estimated monthly total, and any recent price hikes.',
        parameters: { type: 'object', properties: {} },
        execute: async () => {
          const list = detectRecurringCharges(allTxs);
          return {
            totalMonthlyDollars: Number(
              (list.reduce((s, r) => s + r.estimatedMonthlyCents, 0) / 100).toFixed(2)
            ),
            charges: list.map((r) => ({
              merchant: r.merchant,
              category: r.categoryName ?? 'Uncategorized',
              monthlyDollars: Number((r.estimatedMonthlyCents / 100).toFixed(2)),
              occurrences: r.occurrences,
              lastChargedDate: r.lastChargedDate,
              priceChangePercent: r.priceChangePercent,
            })),
          };
        },
      },
    ],
  });

  return {
    question,
    answer: result.text,
    toolsUsed: result.toolsUsed,
    citedTransactions: Array.from(citedMap.values()),
  };
}
