/**
 * The key of the new invoice's draft. The id of the draft is only proposed, so the next copy can get the same one; no
 * invoice id equals this key, ids have no space.
 */
export const NEW_INVOICE_DRAFT = 'new invoice';

/**
 * Invoices not saved by the user yet whose 0 % rates were raised, so that the editor can say so again when reopened:
 * a copy by its id, the new invoice's draft by its key. In memory: the hint is for this visit.
 */
export const raisedInvoices = new Set<string>();
