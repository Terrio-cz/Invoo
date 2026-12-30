import { discountCents, isDiscountTooHigh, splitDiscount } from './discount';
import { VAT_RATES, type Invoice, type InvoiceItem, type SupplierSnapshot, type VatRate } from './invoice';
import { lineTotalCents, roundHalfAway } from './money';

export interface RateTotal {
  rate: VatRate;
  baseCents: number;
  vatCents: number;
}

/** The only source of invoice totals: the form, the list, statistics, the paper and the QR amount all read it. */
export interface Totals {
  /** After every discount, without VAT. */
  baseCents: number;
  vatCents: number;
  totalCents: number;
  /** Per-rate breakdown, VAT payers only, highest rate first. */
  rates: RateTotal[];
  /** Only with an invoice discount: the sum of the lines and what the discount takes off it. */
  discount?: { beforeCents: number; cents: number };
}

/** A row that shows on the invoice: an empty trailing row is ignored. */
export function isFilledItem(item: InvoiceItem): boolean {
  return item.description.trim() !== '' || item.unitPriceCents !== 0;
}

export function filledItems(items: InvoiceItem[]): InvoiceItem[] {
  return items.filter(isFilledItem);
}

/** The line before its discount. */
export function lineBeforeDiscountCents(item: InvoiceItem): number {
  return item.legacyLineCents ?? lineTotalCents(item.quantity, item.unitPriceCents);
}

/** The line after its own discount, as the invoice prints it. */
export function itemTotalCents(item: InvoiceItem): number {
  const beforeCents = lineBeforeDiscountCents(item);
  return item.discount ? beforeCents - discountCents(beforeCents, item.discount) : beforeCents;
}

const sumLines = (items: InvoiceItem[]) => items.reduce((sum, item) => sum + itemTotalCents(item), 0);

/** What the totals of an invoice depend on. */
export type TotalsSource = Pick<Invoice, 'items' | 'discount'> & { supplier: Pick<SupplierSnapshot, 'vatPayer'> };

/**
 * The invoice discount is split between the VAT rates; VAT is computed once per rate from the rate's discounted base
 * (not per line) and rounded half away from zero.
 */
export function invoiceTotals({ items, discount, supplier }: TotalsSource): Totals {
  const lines = filledItems(items);
  const beforeCents = sumLines(lines);
  const cents = discount ? discountCents(beforeCents, discount) : 0;
  const baseCents = beforeCents - cents;
  const discounted = discount ? { discount: { beforeCents, cents } } : {};
  if (!supplier.vatPayer) return { baseCents, vatCents: 0, totalCents: baseCents, rates: [], ...discounted };
  const used = VAT_RATES.filter((rate) => lines.some((item) => item.vatRate === rate));
  const bases = used.map((rate) => sumLines(lines.filter((item) => item.vatRate === rate)));
  const shares = discount ? splitDiscount(bases, discount) : [];
  const rates = used.map((rate, i) => {
    const rateBase = (bases[i] ?? 0) - (shares[i] ?? 0);
    const vatCents = Number(roundHalfAway(BigInt(rateBase) * BigInt(rate), 100n));
    return { rate, baseCents: rateBase, vatCents };
  });
  const vatCents = rates.reduce((sum, r) => sum + r.vatCents, 0);
  return { baseCents, vatCents, totalCents: baseCents + vatCents, rates, ...discounted };
}

export function isItemDiscountTooHigh(item: InvoiceItem): boolean {
  return item.discount !== undefined && isDiscountTooHigh(lineBeforeDiscountCents(item), item.discount);
}

export function isInvoiceDiscountTooHigh({ items, discount }: Pick<Invoice, 'items' | 'discount'>): boolean {
  return discount !== undefined && isDiscountTooHigh(sumLines(filledItems(items)), discount);
}
