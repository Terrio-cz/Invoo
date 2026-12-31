import { isIsoDate } from './dates';
import type { Invoice } from './invoice';
import { sortInvoices } from './invoiceSort';
import { invoiceTotals } from './invoiceTotals';
import { hasOwnIco, isOwnSupplier } from './ownSupplier';

export interface IncomeEntry {
  invoice: Invoice;
  /** What the invoice says to pay. */
  total: number;
  /** The income it is: without VAT for a payer's invoice. */
  cents: number;
}

export interface IncomeGroup {
  entries: IncomeEntry[];
  cents: number;
}

export interface IncomeSummary {
  year: number;
  /** No own IČO is known, so the invoices of every supplier are taken as own. */
  allSuppliers: boolean;
  counted: IncomeGroup;
  /** Paid without a payment date, so of no known year. */
  undated: IncomeGroup;
  /** Paid under another IČO, in this year or undated. */
  otherSupplier: IncomeGroup;
}

const paidDate = ({ paidAt }: Invoice): string => (paidAt !== null && isIsoDate(paidAt) ? paidAt : '');

function group(entries: IncomeEntry[]): IncomeGroup {
  return { entries, cents: entries.reduce((sum, entry) => sum + entry.cents, 0) };
}

/**
 * The income of a calendar year by the day it was received: § 5(1) and § 7(8) of Act 586/1992 Sb. and guideline
 * D-59 to § 7(7) point 3 (money received, not invoices issued). D-59 states that output VAT is no income only to
 * § 6(2), for agency workers. Taking each invoice by its own VAT status when the status changed within the year is
 * our reading.
 */
export function incomeSummary(invoices: readonly Invoice[], ico: string, year: number): IncomeSummary {
  const rows = invoices
    .filter((invoice) => invoice.paid)
    .map((invoice) => {
      const totals = invoiceTotals(invoice);
      return { invoice, total: totals.totalCents, cents: totals.baseCents };
    });
  const byNumber = sortInvoices(rows, { key: 'number', direction: 'asc' });
  const inYear = ({ invoice }: IncomeEntry) => Number(paidDate(invoice).slice(0, 4)) === year;
  const isUndated = ({ invoice }: IncomeEntry) => !paidDate(invoice);
  const own = byNumber.filter(({ invoice }) => isOwnSupplier(invoice, ico));
  const counted = own.filter(inYear).sort((a, b) => paidDate(a.invoice).localeCompare(paidDate(b.invoice)));
  return {
    year,
    allSuppliers: !hasOwnIco(ico),
    counted: group(counted),
    undated: group(own.filter(isUndated)),
    otherSupplier: group(
      byNumber.filter((entry) => !isOwnSupplier(entry.invoice, ico) && (inYear(entry) || isUndated(entry))),
    ),
  };
}

/** This year, last year and every year with a payment, newest first. */
export function incomeYears(invoices: readonly Invoice[], today: string): number[] {
  const thisYear = Number(today.slice(0, 4));
  const paid = invoices
    .filter((invoice) => invoice.paid && paidDate(invoice))
    .map((invoice) => Number(paidDate(invoice).slice(0, 4)));
  return [...new Set([thisYear, thisYear - 1, ...paid])].sort((a, b) => b - a);
}

/** The return is filed in the first half of a year, for the year before. */
export function defaultIncomeYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return Number(today.slice(5, 7)) <= 6 ? year - 1 : year;
}
