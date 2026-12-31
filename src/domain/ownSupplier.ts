import type { Invoice } from './invoice';

/** Whether an invoice was issued under this IČO; a blank IČO on either side counts as own. */
export function isOwnSupplier(invoice: Invoice, ico: string): boolean {
  const compact = (text: string) => text.replace(/\s/g, '');
  const own = compact(ico);
  const other = compact(invoice.supplier.party.ico);
  return !own || !other || own === other;
}
