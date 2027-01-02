import type { Invoice, VatTreatment } from '../domain/invoice';
import { filledItems, hasPricesWithVat } from '../domain/invoiceTotals';

/** What stands beside a VAT payer's amount; the reverse charge has no VAT to include. */
export function vatNote(withVat: boolean, treatment?: VatTreatment): 'včetně DPH' | 'bez DPH' {
  return withVat && treatment !== 'reverseCharge' ? 'včetně DPH' : 'bez DPH';
}

export const discountHint = (note: string) => `Sleva v Kč je ${note}.`;

/** Whether the sum of the lines includes VAT: not when the invoice has nothing but the reverse charge. */
export function sumsWithVat(invoice: Pick<Invoice, 'items' | 'pricesWithVat' | 'supplier'>): boolean {
  const items = filledItems(invoice.items);
  const onlyReverseCharge = items.length > 0 && items.every((item) => item.vatRate === 'reverseCharge');
  return hasPricesWithVat(invoice) && !onlyReverseCharge;
}
