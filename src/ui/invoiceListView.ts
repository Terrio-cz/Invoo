import type { Invoice } from '../domain/invoice';
import { DEFAULT_SORT, type InvoiceSort } from '../domain/invoiceSort';
import type { InvoiceStatus } from '../domain/invoiceStatus';

export interface ListView {
  filter: 'all' | InvoiceStatus;
  query: string;
  sort: InvoiceSort;
}

// Kept in memory only: a customer name or IČO typed into the search must not reach the URL, history or storage.
let kept: { view: ListView; ids: ReadonlySet<string> } | null = null;

export function keepListView(view: ListView, invoices: readonly Invoice[]): void {
  kept = { view, ids: new Set(invoices.map((invoice) => invoice.id)) };
}

/** The view as it was left. An invoice added since then clears the filter and the search, so it is never hidden. */
export function returnToListView(invoices: readonly Invoice[]): ListView {
  if (!kept) return { filter: 'all', query: '', sort: DEFAULT_SORT };
  const { view, ids } = kept;
  return invoices.every((invoice) => ids.has(invoice.id)) ? view : { ...view, filter: 'all', query: '' };
}
