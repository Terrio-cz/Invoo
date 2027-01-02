import { discountCents, isDiscountTooHigh, splitDiscount } from './discount';
import { VAT_TREATMENTS, type Invoice, type InvoiceItem, type SupplierSnapshot, type VatRate } from './invoice';
import { lineTotalCents } from './money';
import { addedVatCents, includedVatCents } from './vatPrice';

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
  /**
   * Only with an invoice discount: the sum of the lines and what the discount takes off it, both as the invoice states
   * its prices, so including VAT where those do.
   */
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
export type TotalsSource = Pick<Invoice, 'items' | 'discount' | 'creditOf' | 'pricesWithVat'> & {
  supplier: Pick<SupplierSnapshot, 'vatPayer'>;
};

/** Whether the prices of the invoice include VAT; a non-payer's have none, whatever the draft remembers. */
export function hasPricesWithVat({
  pricesWithVat,
  supplier,
}: Pick<TotalsSource, 'pricesWithVat' | 'supplier'>): boolean {
  return supplier.vatPayer && pricesWithVat === true;
}

/** VAT of a rate's whole group, given as the invoice states its prices. */
export function rateVatCents(cents: number, rate: VatRate, withVat: boolean): number {
  return withVat ? includedVatCents(cents, rate) : addedVatCents(cents, rate);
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
 * the rate's discounted base (not per line) and rounded half away from zero. Prices with VAT are split the same way,
 * then VAT is taken out of each rate's sum and the base is what remains, so the total is what was agreed. A credit note
 * is computed as the invoice it takes back and negated whole, so a full one cancels it to the haléř.
 */
export function invoiceTotals(source: TotalsSource): Totals {
  const totals = positiveTotals(source);
  return source.creditOf ? negated(totals) : totals;
}

function positiveTotals(source: TotalsSource): Totals {
  const { items, discount, supplier, creditOf } = source;
  const withVat = hasPricesWithVat(source);
  const lines = filledItems(items);
  const beforeCents = sumLines(lines);
  const cents = discount ? discountCents(beforeCents, discount) : 0;
  const afterCents = beforeCents - cents;
  const discounted = discount ? { discount: { beforeCents, cents } } : {};
  if (!supplier.vatPayer) {
    return { baseCents: afterCents, vatCents: 0, totalCents: afterCents, rates: [], ...discounted };
  }
  const used = VAT_TREATMENTS.filter((treatment) => lines.some((item) => item.vatRate === treatment));
  const sums = used.map((treatment) => sumLines(lines.filter((item) => item.vatRate === treatment)));
  const shares = discount ? splitDiscount(sums, discount) : [];
  const rates: RateTotal[] = [];
  const reverseCharge: Pick<Totals, 'reverseChargeCents'> = {};
  used.forEach((treatment, i) => {
    const groupCents = (sums[i] ?? 0) - (shares[i] ?? 0);
    if (treatment === 'reverseCharge') {
      reverseCharge.reverseChargeCents = groupCents;
      return;
    }
    const corrected = treatment === 0 ? undefined : creditOf?.vatCents?.[treatment];
    const vatCents = corrected ?? rateVatCents(groupCents, treatment, withVat);
    rates.push({ rate: treatment, baseCents: withVat ? groupCents - vatCents : groupCents, vatCents });
  });
  const vatCents = rates.reduce((sum, r) => sum + r.vatCents, 0);
  const baseCents = withVat ? afterCents - vatCents : afterCents;
  return { baseCents, vatCents, totalCents: baseCents + vatCents, rates, ...reverseCharge, ...discounted };
}

export function isItemDiscountTooHigh(item: InvoiceItem): boolean {
  return item.discount !== undefined && isDiscountTooHigh(lineBeforeDiscountCents(item), item.discount);
}

export function isInvoiceDiscountTooHigh({ items, discount }: Pick<Invoice, 'items' | 'discount'>): boolean {
  return discount !== undefined && isDiscountTooHigh(sumLines(filledItems(items)), discount);
}
