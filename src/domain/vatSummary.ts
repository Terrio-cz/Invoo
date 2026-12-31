import { isIsoDate } from './dates';
import { VAT_TREATMENTS, type Invoice, type VatTreatment } from './invoice';
import { sortInvoices } from './invoiceSort';
import { invoiceTotals, type Totals } from './invoiceTotals';
import { hasOwnIco, isOwnSupplier } from './ownSupplier';
import { periodRange, type DateRange } from './period';
import { lastFinishedVatPeriod, vatPeriodKey, vatPeriodOf, type VatPeriod, type VatPeriodKind } from './vatPeriod';

export interface VatEntry {
  invoice: Invoice;
  totals: Totals;
  /** What the invoice says to pay. */
  total: number;
}

export interface VatRow {
  treatment: VatTreatment;
  baseCents: number;
  /** Null for the reverse charge: the customer declares the tax. */
  vatCents: number | null;
}

export interface VatGroup {
  entries: VatEntry[];
  /** Only the treatments some invoice of the group has. */
  rows: VatRow[];
  /** Every base, the 0 % and the reverse charge included. */
  baseCents: number;
  vatCents: number;
}

export interface VatSummary {
  period: VatPeriod;
  range: DateRange;
  /** No own IČO is known, so the invoices of every supplier are taken as own. */
  allSuppliers: boolean;
  counted: VatGroup;
  /** A VAT payer's invoices without a DUZP, so of no known period. */
  undated: VatGroup;
  /** Issued under another IČO, in this period or without a DUZP. */
  otherSupplier: VatGroup;
  /** Own invoices issued as a non-payer with an issue date in the period. */
  nonPayerCount: number;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function row(entries: readonly VatEntry[], treatment: VatTreatment): VatRow | null {
  if (treatment === 'reverseCharge') {
    const bases = entries.flatMap(({ totals }) => totals.reverseChargeCents ?? []);
    if (bases.length === 0) return null;
    return { treatment, baseCents: bases.reduce((sum, cents) => sum + cents, 0), vatCents: null };
  }
  const rates = entries.flatMap(({ totals }) => totals.rates.filter(({ rate }) => rate === treatment));
  if (rates.length === 0) return null;
  return {
    treatment,
    baseCents: rates.reduce((sum, rate) => sum + rate.baseCents, 0),
    vatCents: rates.reduce((sum, rate) => sum + rate.vatCents, 0),
  };
}

function group(entries: VatEntry[]): VatGroup {
  return {
    entries,
    rows: VAT_TREATMENTS.flatMap((treatment) => row(entries, treatment) ?? []),
    baseCents: entries.reduce((sum, { totals }) => sum + totals.baseCents, 0),
    vatCents: entries.reduce((sum, { totals }) => sum + totals.vatCents, 0),
  };
}

/**
 * Output VAT of issued invoices by their DUZP. Every figure is added from what each invoice itself prints, so VAT is
 * never computed from the base of a whole period.
 */
export function vatSummary(invoices: readonly Invoice[], ico: string, period: VatPeriod): VatSummary {
  // Never null for a month or a quarter.
  const range = periodRange(period)!;
  const inRange = (date: string) => isIsoDate(date) && range.from <= date && date <= range.to;
  const payer = invoices
    .filter((invoice) => invoice.supplier.vatPayer)
    .map((invoice) => {
      const totals = invoiceTotals(invoice);
      return { invoice, totals, total: totals.totalCents };
    });
  const ordered = sortInvoices(payer, { key: 'number', direction: 'asc' }).sort((a, b) =>
    byText(a.invoice.taxableSupplyDate, b.invoice.taxableSupplyDate),
  );
  const inPeriod = ({ invoice }: VatEntry) => inRange(invoice.taxableSupplyDate);
  const isUndated = ({ invoice }: VatEntry) => !isIsoDate(invoice.taxableSupplyDate);
  const own = ordered.filter(({ invoice }) => isOwnSupplier(invoice, ico));
  return {
    period,
    range,
    allSuppliers: !hasOwnIco(ico),
    counted: group(own.filter(inPeriod)),
    undated: group(own.filter(isUndated)),
    otherSupplier: group(
      ordered.filter((entry) => !isOwnSupplier(entry.invoice, ico) && (inPeriod(entry) || isUndated(entry))),
    ),
    nonPayerCount: invoices.filter(
      (invoice) => !invoice.supplier.vatPayer && isOwnSupplier(invoice, ico) && inRange(invoice.issueDate),
    ).length,
  };
}

/** The current period, the last finished one and every one with an own VAT payer's invoice, newest first. */
export function vatPeriods(invoices: readonly Invoice[], ico: string, kind: VatPeriodKind, today: string): VatPeriod[] {
  const used = invoices
    .filter((i) => i.supplier.vatPayer && isOwnSupplier(i, ico) && isIsoDate(i.taxableSupplyDate))
    .map((i) => vatPeriodOf(i.taxableSupplyDate, kind));
  const all = [vatPeriodOf(today, kind), lastFinishedVatPeriod(today, kind), ...used];
  const unique = new Map(all.map((period) => [vatPeriodKey(period), period]));
  return [...unique].sort(([a], [b]) => byText(b, a)).map(([, period]) => period);
}
