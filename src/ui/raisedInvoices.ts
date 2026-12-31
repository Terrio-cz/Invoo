/**
 * Ids of invoices not saved by the user yet (a copy, a new invoice's draft) whose 0 % rates were raised, so that the
 * editor can say so again when reopened. In memory: the hint is for this visit.
 */
export const raisedInvoices = new Set<string>();
