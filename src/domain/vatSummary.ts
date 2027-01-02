import { isIsoDate } from './dates';
import { importedRoundingCents, isImportedRounding } from './importedItems';
import { isCreditNote, VAT_TREATMENTS, type Invoice, type VatTreatment } from './invoice';
import { compareInvoiceNumbers } from './invoiceSort';
import { filledItems, invoiceTotals, type RateTotal, type Totals } from './invoiceTotals';
import { hasOwnIco, isOwnSupplier } from './ownSupplier';
import { periodRange, type DateRange } from './period';
import { lastFinishedVatPeriod, vatPeriodKey, vatPeriodOf, type VatPeriod, type VatPeriodKind } from './vatPeriod';

export interface VatEntry {
  invoice: Invoice;
  totals: Totals;
  /** The rates of the invoice without the rounding an import wrote, which is no supply; no 0 % rate of it alone. */
  rates: RateTotal[];
  /** The base of the invoice without that rounding. */
  baseCents: number;
  /** 0 also with an invoice discount: it is spread over the rounding, which then stays in the 0 % base. */
  roundingCents: number;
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
  /** What the imports' roundings left out of the bases add up to. */
  roundingCents: number;
}

export interface VatSummary {
  period: VatPeriod;
  range: DateRange;
  /** No own IČO is known, so the invoices of every supplier are taken as own. */
  allSuppliers: boolean;
  counted: VatGroup;
  /** A VAT payer's documents without a DUZP, so of no known period. */
  undated: VatGroup;
  /** Issued under another IČO, in this period or without a DUZP. */
  otherSupplier: VatGroup;
  /** Own invoices issued as a non-payer with an issue date in the period, credit notes left out. */
  nonPayerCount: number;
}

/**
 * The day that decides the VAT period: the DUZP of an invoice; of a credit note the latest of the correction day, the
 * issue date and the day it was sent, § 42(6) of Act 235/2004 Sb. Blank for a document without a DUZP.
 */
export function vatPeriodDate({ creditOf, taxableSupplyDate, sentAt, issueDate }: Invoice): string {
  if (!creditOf || !isIsoDate(taxableSupplyDate)) return taxableSupplyDate;
  return [issueDate, sentAt ?? ''].reduce((latest, date) => (date > latest ? date : latest), taxableSupplyDate);
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function row(entries: readonly VatEntry[], treatment: VatTreatment): VatRow | null {
  if (treatment === 'reverseCharge') {
    const bases = entries.flatMap(({ totals }) => totals.reverseChargeCents ?? []);
    if (bases.length === 0) return null;
    return { treatment, baseCents: bases.reduce((sum, cents) => sum + cents, 0), vatCents: null };
  }
  const rates = entries.flatMap((entry) => entry.rates.filter(({ rate }) => rate === treatment));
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
    baseCents: entries.reduce((sum, { baseCents }) => sum + baseCents, 0),
    vatCents: entries.reduce((sum, { totals }) => sum + totals.vatCents, 0),
    roundingCents: entries.reduce((sum, { roundingCents }) => sum + roundingCents, 0),
  };
}

/**
 * The rates of `invoice` without the rounding an import wrote, which is no supply. A 0 % rate made of that rounding
 * alone is left out.
 */
export function supplyRates(invoice: Invoice, rates: readonly RateTotal[]): RateTotal[] {
  const roundingCents = importedRoundingCents(invoice);
  return rates.flatMap((rate) => {
    if (rate.rate !== 0 || roundingCents === 0) return rate;
    const supply = filledItems(invoice.items).some((item) => item.vatRate === 0 && !isImportedRounding(item));
    return supply ? { ...rate, baseCents: rate.baseCents - roundingCents } : [];
  });
}

function entry(invoice: Invoice): VatEntry {
  const totals = invoiceTotals(invoice);
  const roundingCents = importedRoundingCents(invoice);
  const rates = supplyRates(invoice, totals.rates);
  return { invoice, totals, rates, baseCents: totals.baseCents - roundingCents, roundingCents };
}

/**
 * Output VAT by vatPeriodDate. Every figure is added from what each document itself prints, so VAT is never computed
 * from the base of a whole period. Only the rounding of an imported invoice is kept out of the bases.
 */
export function vatSummary(invoices: readonly Invoice[], ico: string, period: VatPeriod): VatSummary {
  // Never null for a month or a quarter.
  const range = periodRange(period)!;
  const inRange = (date: string) => isIsoDate(date) && range.from <= date && date <= range.to;
  const payer = invoices.filter((invoice) => invoice.supplier.vatPayer).map(entry);
  const ordered = payer.sort(
    (a, b) =>
      byText(vatPeriodDate(a.invoice), vatPeriodDate(b.invoice)) ||
      compareInvoiceNumbers(a.invoice.number, b.invoice.number),
  );
  const inPeriod = ({ invoice }: VatEntry) => inRange(vatPeriodDate(invoice));
  const isUndated = ({ invoice }: VatEntry) => !isIsoDate(vatPeriodDate(invoice));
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
      (invoice) =>
        !invoice.supplier.vatPayer &&
        !isCreditNote(invoice) &&
        isOwnSupplier(invoice, ico) &&
        inRange(invoice.issueDate),
    ).length,
  };
}

/**
 * The current period, the last finished one and every one with a VAT payer's invoice, newest first. Another IČO counts
 * too: its invoices are listed as left out.
 */
export function vatPeriods(invoices: readonly Invoice[], kind: VatPeriodKind, today: string): VatPeriod[] {
  const used = invoices
    .filter((i) => i.supplier.vatPayer && isIsoDate(vatPeriodDate(i)))
    .map((i) => vatPeriodOf(vatPeriodDate(i), kind));
  const all = [vatPeriodOf(today, kind), lastFinishedVatPeriod(today, kind), ...used];
  const unique = new Map(all.map((period) => [vatPeriodKey(period), period]));
  return [...unique].sort(([a], [b]) => byText(b, a)).map(([, period]) => period);
}
