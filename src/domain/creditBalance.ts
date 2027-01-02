import type { Invoice } from './invoice';
import { invoiceTotals } from './invoiceTotals';

/** What the credit notes of an invoice change about it; the figures are positive. */
export interface CreditBalance {
  /** The sum of its credit notes. */
  creditedCents: number;
  /** What the customer owes after the credits that lower the payment; a refund goes back apart and is not in it. */
  owedCents: number;
  /** The sum of its credit notes whose money goes back. */
  refundCents: number;
}

export function creditsOf(invoices: readonly Invoice[], originalId: string): Invoice[] {
  return invoices.filter(({ creditOf }) => creditOf?.id === originalId);
}

/** By the id of the invoice; an invoice without credit notes is not in the map. */
export function creditBalances(invoices: readonly Invoice[]): ReadonlyMap<string, CreditBalance> {
  const credited = new Map<string, { all: number; unpaid: number }>();
  for (const credit of invoices) {
    if (!credit.creditOf) continue;
    const { id, refund } = credit.creditOf;
    const sums = credited.get(id) ?? { all: 0, unpaid: 0 };
    const cents = invoiceTotals(credit).totalCents;
    credited.set(id, { all: sums.all - cents, unpaid: sums.unpaid - (refund ? 0 : cents) });
  }
  const balances = new Map<string, CreditBalance>();
  for (const invoice of invoices) {
    const sums = credited.get(invoice.id);
    if (!sums) continue;
    const owedCents = Math.max(0, invoiceTotals(invoice).totalCents - sums.unpaid);
    balances.set(invoice.id, { creditedCents: sums.all, owedCents, refundCents: sums.all - sums.unpaid });
  }
  return balances;
}

/**
 * Brings the credits that only lower the payment in line with their invoice: what it brings in on the day it is paid
 * is its total less them. A refund keeps the day its money went back.
 */
export function settleCredits<T extends { invoices: Invoice[] }>(data: T, originalId: string): T {
  const original = data.invoices.find(({ id }) => id === originalId);
  if (!original) return data;
  const { paid, paidAt } = original;
  const follows = ({ creditOf }: Invoice) => creditOf?.id === originalId && !creditOf.refund;
  return { ...data, invoices: data.invoices.map((i) => (follows(i) ? { ...i, paid, paidAt } : i)) };
}
