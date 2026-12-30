import { addDays, isIsoDate } from './dates';

/** A month (1 to 12), a quarter (1 to 4), a calendar year, or two ISO dates. */
export type Period =
  | { kind: 'month'; year: number; month: number }
  | { kind: 'quarter'; year: number; quarter: number }
  | { kind: 'year'; year: number }
  | { kind: 'custom'; from: string; to: string };

/** Both ends included. */
export interface DateRange {
  from: string;
  to: string;
}

function monthsRange(year: number, firstMonth: number, months: number): DateRange {
  const firstDay = (y: number, m: number) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`;
  const next = firstMonth - 1 + months;
  return {
    from: firstDay(year, firstMonth),
    to: addDays(firstDay(year + Math.floor(next / 12), (next % 12) + 1), -1),
  };
}

/** Null for a custom range that is incomplete, invalid or ends before it starts. */
export function periodRange(period: Period): DateRange | null {
  if (period.kind === 'month') return monthsRange(period.year, period.month, 1);
  if (period.kind === 'quarter') return monthsRange(period.year, period.quarter * 3 - 2, 3);
  if (period.kind === 'year') return monthsRange(period.year, 1, 12);
  const { from, to } = period;
  return isIsoDate(from) && isIsoDate(to) && from <= to ? { from, to } : null;
}
