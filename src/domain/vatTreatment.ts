import { VAT_TREATMENTS, type Invoice, type InvoiceItem, type VatTreatment } from './invoice';
import { filledItems } from './invoiceTotals';

// The domestic reverse charge (přenesená daňová povinnost, PDP), Act 235/2004 Sb., read in the versions valid in 2026
// and from 1. 1. 2027 at https://www.zakonyprolidi.cz/cs/2004-235:
// - § 92a: between VAT payers, for a supply in the Czech Republic listed in § 92b to 92f; the customer declares the
//   tax.
// - § 29(1)(d): the document carries the customer's DIČ.
// - § 29(2)(c): it says "daň odvede zákazník".
// - § 29(3)(e): the VAT rate and the VAT amount may be left out, so Invoo prints neither.

/** The short name of the treatment: "21 %" or "PDP". */
export function vatLabel(treatment: VatTreatment): string {
  return treatment === 'reverseCharge' ? 'PDP' : `${treatment} %`;
}

/** The treatment behind the value of a form control, else null. */
export function parseVatTreatment(value: string): VatTreatment | null {
  return VAT_TREATMENTS.find((treatment) => String(treatment) === value) ?? null;
}

/** Whether the invoice falls under the rules above: only a VAT payer's one, for an item that shows on it. */
export function usesReverseCharge({ items, supplier }: Pick<Invoice, 'items' | 'supplier'>): boolean {
  return supplier.vatPayer && filledItems(items).some((item) => item.vatRate === 'reverseCharge');
}

/** The items as a non-payer has them, who cannot use the reverse charge. */
export function withoutReverseCharge(items: InvoiceItem[]): InvoiceItem[] {
  return items.map((item) => (item.vatRate === 'reverseCharge' ? { ...item, vatRate: 0 } : item));
}
