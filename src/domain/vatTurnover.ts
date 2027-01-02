import type { Invoice } from './invoice';
import { invoiceTotals } from './invoiceTotals';
import { isOwnSupplier } from './ownSupplier';

/**
 * Act 235/2004 Sb.: turnover is consideration without tax (§ 4a); a calendar year's turnover above `turnoverCents`
 * (§ 6(1)) or above `immediateCents` (§ 6(2)(b)) makes a payer. The application is due within 10 working days from
 * the day of exceeding (§ 94(1)).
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

/** A credit note lowers the turnover of the year its invoice counts in: our reading of § 4a. */
const turnoverDate = ({ creditOf, issueDate }: Invoice) => creditOf?.issueDate ?? issueDate;

/** Turnover by issue date of the invoices of one IČO. */
export function vatTurnover(invoices: Invoice[], ico: string, today: string): VatTurnover {
  const counted = invoices.filter((invoice) => isOwnSupplier(invoice, ico));
  const yearTurnover = (year: number): YearTurnover => {
    const cents = counted
      .filter((invoice) => turnoverDate(invoice).slice(0, 4) === String(year))
      .reduce((sum, invoice) => sum + invoiceTotals(invoice).baseCents, 0);
    return { year, cents, state: turnoverState(cents) };
  };
  const year = Number(today.slice(0, 4));
  const previous = yearTurnover(year - 1);
  const exceeded = previous.state === 'over' || previous.state === 'overImmediate';
  return {
    current: yearTurnover(year),
    previousOver: previous.year >= VAT_LIMITS.firstYear && exceeded ? previous : null,
    undatedCount: counted.filter((invoice) => !turnoverDate(invoice)).length,
  };
}
