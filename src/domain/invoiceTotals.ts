import { discountCents, isDiscountTooHigh, splitDiscount } from './discount';
import { VAT_TREATMENTS, type Invoice, type InvoiceItem, type SupplierSnapshot, type VatRate } from './invoice';
import { lineTotalCents, roundHalfAway } from './money';

export interface RateTotal {
  rate: VatRate;
  baseCents: number;
  vatCents: number;
}

/**
 * The only source of invoice totals: the form, the list, statistics, the paper and the QR amount all read it. Every
 * figure of a credit note is negative.
 */
export interface Totals {
  /** After every discount, without VAT. */
  baseCents: number;
  vatCents: number;
  totalCents: number;
  /** Per-rate breakdown, VAT payers only, highest rate first; the reverse charge is not a rate and is not here. */
  rates: RateTotal[];
  /** Only when a VAT payer's item is under the reverse charge: its base after every discount, part of baseCents. */
  reverseChargeCents?: number;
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
export type TotalsSource = Pick<Invoice, 'items' | 'discount' | 'creditOf'> & {
  supplier: Pick<SupplierSnapshot, 'vatPayer'>;
};

/** VAT of a rate's whole base, rounded half away from zero. */
export function rateVatCents(baseCents: number, rate: VatRate): number {
  return Number(roundHalfAway(BigInt(baseCents) * BigInt(rate), 100n));
}

// Not -x: that turns 0 into -0, which prints as "-0".
const negative = (cents: number) => 0 - cents;

function negated({ baseCents, vatCents, totalCents, rates, reverseChargeCents, discount }: Totals): Totals {
  return {
    baseCents: negative(baseCents),
    vatCents: negative(vatCents),
    totalCents: negative(totalCents),
    rates: rates.map((r) => ({ rate: r.rate, baseCents: negative(r.baseCents), vatCents: negative(r.vatCents) })),
    ...(reverseChargeCents === undefined ? {} : { reverseChargeCents: negative(reverseChargeCents) }),
    ...(discount ? { discount: { beforeCents: negative(discount.beforeCents), cents: negative(discount.cents) } } : {}),
  };
}

/**
 * The invoice discount is split between the VAT rates and the reverse charge base; VAT is computed once per rate from
 * the rate's discounted base (not per line) and rounded half away from zero. A credit note is computed as the invoice
 * it takes back and negated whole, so a full one cancels it to the haléř.
 */
export function invoiceTotals(source: TotalsSource): Totals {
  const totals = positiveTotals(source);
  return source.creditOf ? negated(totals) : totals;
}

function positiveTotals({ items, discount, supplier, creditOf }: TotalsSource): Totals {
  const lines = filledItems(items);
  const beforeCents = sumLines(lines);
  const cents = discount ? discountCents(beforeCents, discount) : 0;
  const baseCents = beforeCents - cents;
  const discounted = discount ? { discount: { beforeCents, cents } } : {};
  if (!supplier.vatPayer) return { baseCents, vatCents: 0, totalCents: baseCents, rates: [], ...discounted };
  const used = VAT_TREATMENTS.filter((treatment) => lines.some((item) => item.vatRate === treatment));
  const bases = used.map((treatment) => sumLines(lines.filter((item) => item.vatRate === treatment)));
  const shares = discount ? splitDiscount(bases, discount) : [];
  const rates: RateTotal[] = [];
  const reverseCharge: Pick<Totals, 'reverseChargeCents'> = {};
  used.forEach((treatment, i) => {
    const groupBase = (bases[i] ?? 0) - (shares[i] ?? 0);
    if (treatment === 'reverseCharge') {
      reverseCharge.reverseChargeCents = groupBase;
      return;
    }
    const corrected = treatment === 0 ? undefined : creditOf?.vatCents?.[treatment];
    const vatCents = corrected ?? rateVatCents(groupBase, treatment);
    rates.push({ rate: treatment, baseCents: groupBase, vatCents });
  });
  const vatCents = rates.reduce((sum, r) => sum + r.vatCents, 0);
  return { baseCents, vatCents, totalCents: baseCents + vatCents, rates, ...reverseCharge, ...discounted };
}

export function isItemDiscountTooHigh(item: InvoiceItem): boolean {
  return item.discount !== undefined && isDiscountTooHigh(lineBeforeDiscountCents(item), item.discount);
}

export function isInvoiceDiscountTooHigh({ items, discount }: Pick<Invoice, 'items' | 'discount'>): boolean {
  return discount !== undefined && isDiscountTooHigh(sumLines(filledItems(items)), discount);
}
