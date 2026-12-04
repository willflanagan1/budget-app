/**
 * Date and month-boundary utilities.
 * All dates use ISO calendar strings: YYYY-MM-DD for dates, YYYY-MM for budget months.
 */

export const BUDGET_MONTH_REGEX = /^\d{4}-\d{2}$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function toBudgetMonth(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function getCurrentBudgetMonth(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getTodayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftBudgetMonth(budgetMonth: string, deltaMonths: number): string {
  const [yStr, mStr] = budgetMonth.split('-');
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const shifted = new Date(Date.UTC(year, monthIndex + deltaMonths, 1));
  const nextYear = shifted.getUTCFullYear();
  const nextMonth = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${nextYear}-${nextMonth}`;
}

export function daysInBudgetMonth(budgetMonth: string): number {
  const [yStr, mStr] = budgetMonth.split('-');
  return new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
}

export function formatBudgetMonthLabel(budgetMonth: string): string {
  const [yStr, mStr] = budgetMonth.split('-');
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 15));
  return date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortMonthLabel(budgetMonth: string): string {
  const [yStr, mStr] = budgetMonth.split('-');
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 15));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

/** Compact month abbreviation (e.g. "2026-10" -> "Oct") for tight mobile headers. */
export function formatMonthAbbr(budgetMonth: string): string {
  const [yStr, mStr] = budgetMonth.split('-');
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 15));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Compact calendar date (e.g. "2026-12-03" -> "Dec 3") for mobile rows. */
export function formatShortDate(isoDate: string): string {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const date = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** Compact local date+time (e.g. "Dec 3, 6:10 PM") for mobile activity rows. */
export function formatCompactDateTime(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export interface BoundaryShiftSuggestion {
  direction: 'prev' | 'next';
  targetBudgetMonth: string;
  targetLabel: string;
  reason: string;
}

/**
 * Detects whether a transaction falls in the month-boundary window (days 1–3 or 29–31)
 * and suggests the adjacent month when it hasn't already been shifted there.
 */
export function getMonthBoundarySuggestion(
  transactionDate: string,
  currentBudgetMonth: string
): BoundaryShiftSuggestion | null {
  const day = Number(transactionDate.slice(8, 10));
  const naturalMonth = toBudgetMonth(transactionDate);

  if (day <= 3) {
    const prevMonth = shiftBudgetMonth(naturalMonth, -1);
    if (currentBudgetMonth === naturalMonth) {
      return {
        direction: 'prev',
        targetBudgetMonth: prevMonth,
        targetLabel: formatShortMonthLabel(prevMonth),
        reason: `Posted early in the month (day ${day}) — may belong to ${formatShortMonthLabel(prevMonth)}`,
      };
    }
  }

  const totalDays = daysInBudgetMonth(naturalMonth);
  if (day >= totalDays - 2) {
    const nextMonth = shiftBudgetMonth(naturalMonth, 1);
    if (currentBudgetMonth === naturalMonth) {
      return {
        direction: 'next',
        targetBudgetMonth: nextMonth,
        targetLabel: formatShortMonthLabel(nextMonth),
        reason: `End-of-month purchase (day ${day}) — may belong to ${formatShortMonthLabel(nextMonth)}`,
      };
    }
  }

  return null;
}

export function isMonthBoundaryDate(isoDate: string): boolean {
  const day = Number(isoDate.slice(8, 10));
  if (day <= 3) return true;
  const totalDays = daysInBudgetMonth(toBudgetMonth(isoDate));
  return day >= totalDays - 2;
}

/** Signed whole-day difference (dateB - dateA) between two YYYY-MM-DD strings. */
export function isoDayDiff(dateA: string, dateB: string): number {
  const msA = Date.parse(`${dateA}T00:00:00Z`);
  const msB = Date.parse(`${dateB}T00:00:00Z`);
  return Math.round((msB - msA) / 86_400_000);
}

/** Absolute whole-day difference between two YYYY-MM-DD strings. */
export function isoDayDiffAbs(dateA: string, dateB: string): number {
  return Math.abs(isoDayDiff(dateA, dateB));
}
