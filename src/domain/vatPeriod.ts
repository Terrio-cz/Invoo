import type { Period } from './period';

export type VatPeriodKind = 'month' | 'quarter';

/** What a VAT return is filed for. */
export type VatPeriod = Extract<Period, { kind: VatPeriodKind }>;

export function vatPeriodOf(isoDate: string, kind: VatPeriodKind): VatPeriod {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  return kind === 'month' ? { kind, year, month } : { kind, year, quarter: Math.ceil(month / 3) };
}

/** The period before the one `today` is in. */
export function lastFinishedVatPeriod(today: string, kind: VatPeriodKind): VatPeriod {
  const current = vatPeriodOf(today, kind);
  if (current.kind === 'month') {
    return current.month > 1
      ? { ...current, month: current.month - 1 }
      : { ...current, year: current.year - 1, month: 12 };
  }
  return current.quarter > 1
    ? { ...current, quarter: current.quarter - 1 }
    : { ...current, year: current.year - 1, quarter: 4 };
}

/** "2026-11" or "2026-Q4"; keys of one kind sort by time. */
export function vatPeriodKey(period: VatPeriod): string {
  const part = period.kind === 'month' ? String(period.month).padStart(2, '0') : `Q${period.quarter}`;
  return `${String(period.year).padStart(4, '0')}-${part}`;
}
