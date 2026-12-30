import type { Invoice } from './invoice';
import { computeTotals } from './invoiceTotals';

/**
 * Act 235/2004 Sb.: turnover is consideration without tax (§ 4a); a calendar year's turnover above `turnoverCents`
 * (§ 6(1)) or above `immediateCents` (§ 6(2)(b)) makes a payer. The deadline for the application, 10 working days
 * from exceeding, is from GFŘ information ref. 11977/25/7100-30118-203500, points 1.1.1 and 1.4.
 */
export const VAT_LIMITS = {
  warnCents: 160_000_000,
  turnoverCents: 200_000_000,
  immediateCents: 253_650_000,
  firstYear: 2025,
} as const;

export type TurnoverState = 'below' | 'near' | 'over' | 'overImmediate';

export interface YearTurnover {
  year: number;
  cents: number;
  state: TurnoverState;
}

export interface VatTurnover {
  current: YearTurnover;
  /** Last year, only when it exceeded a limit. */
  previousOver: YearTurnover | null;
  undatedCount: number;
}

function turnoverState(cents: number): TurnoverState {
  if (cents > VAT_LIMITS.immediateCents) return 'overImmediate';
  if (cents > VAT_LIMITS.turnoverCents) return 'over';
  return cents >= VAT_LIMITS.warnCents ? 'near' : 'below';
}

/** Turnover by issue date of the invoices of one IČO; a blank IČO on either side counts. */
export function vatTurnover(invoices: Invoice[], ico: string, today: string): VatTurnover {
  const compact = (text: string) => text.replace(/\s/g, '');
  const own = compact(ico);
  const counted = invoices.filter((invoice) => {
    const other = compact(invoice.supplier.party.ico);
    return !own || !other || own === other;
  });
  const yearTurnover = (year: number): YearTurnover => {
    const cents = counted
      .filter((invoice) => invoice.issueDate.slice(0, 4) === String(year))
      .reduce((sum, invoice) => sum + computeTotals(invoice.items, invoice.supplier.vatPayer).baseCents, 0);
    return { year, cents, state: turnoverState(cents) };
  };
  const year = Number(today.slice(0, 4));
  const previous = yearTurnover(year - 1);
  const exceeded = previous.state === 'over' || previous.state === 'overImmediate';
  return {
    current: yearTurnover(year),
    previousOver: previous.year >= VAT_LIMITS.firstYear && exceeded ? previous : null,
    undatedCount: counted.filter((invoice) => !invoice.issueDate).length,
  };
}
