import { customerKey } from '../domain/customerKey';
import type { Invoice } from '../domain/invoice';
import { DEFAULT_SORT, type InvoiceSort } from '../domain/invoiceSort';
import type { InvoiceStatus } from '../domain/invoiceStatus';

export interface ListView {
  filter: 'all' | InvoiceStatus;
  query: string;
  sort: InvoiceSort;
  /** How many of the matching rows are on the page. */
  shown: number;
}

export const FIRST_SHOWN = 100;

// Kept in memory only: a customer name or IČO typed into the search must not reach the URL, history or storage.
let kept: { view: ListView; invoices: readonly Invoice[] } | null = null;

// The id alone is the number, which a restored backup can reuse for another invoice.
const identity = ({ id, issueDate, customer }: Invoice) => JSON.stringify([id, issueDate, customerKey(customer)]);

export function keepListView(view: ListView, invoices: readonly Invoice[]): void {
  // Runs after every keystroke, so the identities are built only on return.
  kept = { view, invoices };
}

/**
 * The view as it was left. An invoice not known by number, customer and issue date (new, restored, or edited in one
 * of them) clears the filter and the search and returns to the first rows, so it is never hidden.
 */
export function returnToListView(invoices: readonly Invoice[]): ListView {
  if (!kept) return { filter: 'all', query: '', sort: DEFAULT_SORT, shown: FIRST_SHOWN };
  const { view } = kept;
  const known = new Set(kept.invoices.map(identity));
  return invoices.every((invoice) => known.has(identity(invoice)))
    ? view
    : { ...view, filter: 'all', query: '', shown: FIRST_SHOWN };
}
