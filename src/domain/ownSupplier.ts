import type { Invoice } from './invoice';

const compact = (text: string) => text.replace(/\s/g, '');

/** Whether there is an IČO to tell own invoices by; without one every supplier counts as own. */
export function hasOwnIco(ico: string): boolean {
  return compact(ico) !== '';
}

/** Whether an invoice was issued under this IČO; a blank IČO on either side counts as own. */
export function isOwnSupplier(invoice: Invoice, ico: string): boolean {
  const own = compact(ico);
  const other = compact(invoice.supplier.party.ico);
  return !own || !other || own === other;
}
