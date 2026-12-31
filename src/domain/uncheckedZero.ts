import type { Invoice, InvoiceItem } from './invoice';
import { filledItems } from './invoiceTotals';

// The row id carries the open question about a 0 % nobody confirmed. The migration numbers its rows from 1 (v1 had no
// VAT rates), and the draft of a new invoice gives such a number to a row filled from a saved item whose 0 % has an
// unknown origin. An invoice has at most LIMITS.itemsPerInvoice rows, so the number has 1 to 3 digits. Every other row
// has the 8 hex characters of an id made in Invoo; those can all be digits, so the length counts too.
const UNCHECKED_ID = /^[1-9]\d{0,2}$/;

export function uncheckedRowId(index: number): string {
  return String(index + 1);
}

/** The rows the user filled from a saved item or set the rate of in the editor; any other row is read by its id. */
export type RateQuestions = ReadonlyMap<string, 'open' | 'answered'>;

function isOpen(id: string, questions?: RateQuestions): boolean {
  const known = questions?.get(id);
  return known ? known === 'open' : UNCHECKED_ID.test(id);
}

/** A 0 % nobody chose: it came from the migration or from a saved item of unknown origin. */
export function isUncheckedZero(item: InvoiceItem, questions?: RateQuestions): boolean {
  return item.vatRate === 0 && isOpen(item.id, questions);
}

export function asksToCheckZero(
  { items, supplier }: Pick<Invoice, 'items' | 'supplier'>,
  questions?: RateQuestions,
): boolean {
  return supplier.vatPayer && filledItems(items).some((item) => isUncheckedZero(item, questions));
}

/** The rows as checked by the user: the ids that ask replaced, the same array when there is none. */
export function withCheckedRows(items: InvoiceItem[], newId: () => string): InvoiceItem[] {
  if (!items.some((item) => UNCHECKED_ID.test(item.id))) return items;
  return items.map((item) => (UNCHECKED_ID.test(item.id) ? { ...item, id: newId() } : item));
}

/**
 * The rows as a draft stores them, so that a reload reads the questions back off the ids: an open row whose id does not
 * ask gets the smallest number no row keeps, an answered row whose id asks gets a new id. The same array when every id
 * already says it.
 */
export function withQuestionsInIds(items: InvoiceItem[], questions: RateQuestions, newId: () => string): InvoiceItem[] {
  const open = (item: InvoiceItem) => isOpen(item.id, questions);
  const told = (item: InvoiceItem) => open(item) === UNCHECKED_ID.test(item.id);
  if (items.every(told)) return items;
  const kept = new Set(items.filter((item) => open(item) && told(item)).map((item) => item.id));
  let number = 0;
  const freeNumber = () => {
    do number += 1;
    while (kept.has(String(number)));
    return String(number);
  };
  return items.map((item) => (told(item) ? item : { ...item, id: open(item) ? freeNumber() : newId() }));
}
