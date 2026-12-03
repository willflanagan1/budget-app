/**
 * All monetary amounts in the application are stored as signed integer cents.
 * Negative = outflow (expense), Positive = inflow (income/refund).
 */

export function parseDollarsToCents(input: string | number): number {
  if (typeof input === 'number') {
    return Math.round(input * 100);
  }
  const cleaned = input.replace(/[$,\s]/g, '');
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid dollar amount: "${input}"`);
  }
  return Math.round(parsed * 100);
}

export function formatCents(
  cents: number,
  options?: { showSign?: boolean; hideDecimalsIfWhole?: boolean }
): string {
  const absDollars = Math.abs(cents) / 100;
  const isWhole = cents % 100 === 0;
  const minFractionDigits = options?.hideDecimalsIfWhole && isWhole ? 0 : 2;
  const formatted = absDollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: minFractionDigits,
    maximumFractionDigits: 2,
  });

  if (cents < 0) return `-${formatted}`;
  if (cents > 0 && options?.showSign) return `+${formatted}`;
  return formatted;
}
