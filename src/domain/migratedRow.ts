import type { Invoice, InvoiceItem } from './invoice';
import { filledItems } from './invoiceTotals';

// The row id tells a migrated row that was never saved in the editor since: the migration numbers the rows from 1 (at
// most LIMITS.itemsPerInvoice), every row made in Invoo has 8 hex characters. Those can all be digits, so the length
// counts too.
const MIGRATED_ID = /^[1-9]\d{0,2}$/;

export function migratedRowId(index: number): string {
  return String(index + 1);
}

/** A 0 % nobody chose: v1 had no VAT rates. */
export function isUncheckedZero(item: InvoiceItem): boolean {
  return item.vatRate === 0 && MIGRATED_ID.test(item.id);
}

export function asksToCheckZero({ items, supplier }: Pick<Invoice, 'items' | 'supplier'>): boolean {
  return supplier.vatPayer && filledItems(items).some(isUncheckedZero);
}

/**
 * The rows as checked by the user: the migrated ids (of the `checked` rows only, when given) replaced, the same array
 * when there is none.
 */
export function withCheckedRows(
  items: InvoiceItem[],
  newId: () => string,
  checked?: Pick<ReadonlySet<string>, 'has'>,
): InvoiceItem[] {
  const replaced = (item: InvoiceItem) => MIGRATED_ID.test(item.id) && (checked?.has(item.id) ?? true);
  if (!items.some(replaced)) return items;
  return items.map((item) => (replaced(item) ? { ...item, id: newId() } : item));
}
