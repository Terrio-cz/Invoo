import type { Invoice, InvoiceItem } from '../domain/invoice';
import { filledItems } from '../domain/invoiceTotals';
import { priceWithoutVatCents } from '../domain/vatPrice';
import { sumsWithVat } from './vatNote';

/** How the items of an invoice are headed and priced, on the page and in its picture alike. */
export interface PaperPrices {
  unitTitle: string;
  discountTitle: string;
  lineTitle: string;
  /** Beside the sum of the lines, which only an invoice discount brings. */
  sumLabel: string;
  unitPriceCents: (item: InvoiceItem) => number;
}

/**
 * The unit price of a tax document is the one without VAT (§ 29(1) of Act 235/2004 Sb.), so prices with VAT are shown
 * without it and only the lines and the discounts in Kč stay as they were agreed. Lines under the reverse charge among
 * them have no VAT, so no title then says that all of them include it.
 */
export function paperPrices(invoice: Invoice): PaperPrices {
  const { vatPayer } = invoice.supplier;
  if (!sumsWithVat(invoice)) {
    return {
      unitTitle: vatPayer ? 'Cena bez DPH' : 'Cena za j.',
      discountTitle: 'Sleva',
      lineTitle: vatPayer ? 'Základ' : 'Celkem',
      sumLabel: vatPayer ? 'Součet položek bez DPH' : 'Součet položek',
      unitPriceCents: (item) => item.unitPriceCents,
    };
  }
  const items = filledItems(invoice.items);
  const allWithVat = !items.some((item) => item.vatRate === 'reverseCharge');
  const inCrowns = items.some((item) => item.discount?.kind === 'amount');
  return {
    unitTitle: 'Cena bez DPH',
    discountTitle: allWithVat && inCrowns ? 'Sleva s DPH' : 'Sleva',
    lineTitle: allWithVat ? 'Celkem s DPH' : 'Celkem',
    sumLabel: allWithVat ? 'Součet položek s DPH' : 'Součet položek',
    unitPriceCents: (item) => priceWithoutVatCents(item.unitPriceCents, item.vatRate),
  };
}
