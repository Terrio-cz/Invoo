import type { Invoice } from '../domain/invoice';
import { filledItems } from '../domain/invoiceTotals';

/**
 * The key of the new invoice's draft. The id of the draft is only proposed, so the next copy can get the same one; no
 * invoice id equals this key, ids have no space.
 */
export const NEW_INVOICE_DRAFT = 'new invoice';

/**
 * The key of a copy. Its id is made of its number, which another invoice can get (after the copy is deleted, or when
 * the linked file brings one), so the id of a row, made for the copy alone, goes with it: the first one that saving
 * keeps, as empty rows are not saved.
 */
export const copyKey = (copy: Invoice): string => `${copy.id} ${filledItems(copy.items)[0]?.id ?? ''}`;

/**
 * Invoices not saved by the user yet whose 0 % rates were raised, so that the editor can say so again when reopened:
 * a copy by its key, the new invoice's draft by its own. In memory: the hint is for this visit.
 */
export const raisedInvoices = new Set<string>();
