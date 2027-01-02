import type { CreditBalance } from '../domain/creditBalance';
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

/** From this many stored documents the list has its filter totals, search, sorting and month headings. */
export const LIST_TOOLS_FROM = 5;

const PLAIN_VIEW: ListView = { filter: 'all', query: '', sort: DEFAULT_SORT, shown: FIRST_SHOWN };

/** The view the list is drawn with. A short list has no controls, so a kept filter must not hide a row there. */
export function viewFor(view: ListView, documents: number): ListView {
  return documents < LIST_TOOLS_FROM ? PLAIN_VIEW : view;
}

/**
 * The payment button of a row, shown only where `paidLock` allows the press: none for a credit note that only lowers
 * the payment, none to pay a fully credited invoice, and none to unpay one whose money goes back.
 */
export function paymentButton(invoice: Invoice, balance: CreditBalance | undefined): 'pay' | 'undo' | null {
  if (invoice.creditOf) {
    if (!invoice.creditOf.refund) return null;
  } else if (invoice.paid) {
    if (balance && balance.refundCents > 0) return null;
  } else if (balance?.owedCents === 0) return null;
  return invoice.paid ? 'undo' : 'pay';
}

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
 * of them) clears the filter and the search, so it is never filtered out. The shown rows stay as they were.
 */
export function returnToListView(invoices: readonly Invoice[]): ListView {
  if (!kept) return PLAIN_VIEW;
  const { view } = kept;
  const known = new Set(kept.invoices.map(identity));
  return invoices.every((invoice) => known.has(identity(invoice))) ? view : { ...view, filter: 'all', query: '' };
}
