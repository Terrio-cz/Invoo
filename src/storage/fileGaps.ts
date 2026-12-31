import type { Invoice } from '../domain/invoice';
import type { AppData } from './appData';
import { undonePlaces, type OwnChange } from './ownChanges';

/**
 * Why a file changed elsewhere is not loaded without asking: what the data here holds and the file does not.
 * Invoices are named by number.
 */
export interface FileGaps {
  /** Invoices the file lacks. */
  missing: string[];
  /** Invoices the file holds as another invoice of the same number, in an older version or without a change made here. */
  different: string[];
  /** The file lacks something else saved here: the supplier or a change of it, a saved customer or item, a deletion. */
  other: boolean;
}

/** Saved earlier than the invoice here, as far as both times can be read. */
function savedEarlier(file: string, local: string): boolean {
  if (file === local) return false;
  const here = Date.parse(local);
  if (Number.isNaN(here)) return false;
  const there = Date.parse(file);
  return Number.isNaN(there) || there < here;
}

/**
 * The invoice of the file may be a later version of the one here. The id comes from the number, so two computers give
 * it to two different invoices; a row in common tells that one was made from the other.
 */
function mayFollow(local: Invoice, file: Invoice): boolean {
  if (JSON.stringify(local) === JSON.stringify(file)) return true;
  const rows = new Set(local.items.map((item) => item.id));
  return file.items.some((item) => rows.has(item.id)) && !savedEarlier(file.savedAt, local.savedAt);
}

/**
 * What stands against loading `file` over `local`; null when the file may be a later version of it. Both as the reader
 * builds them. A synchronized folder keeps whichever file came last, also one written without the data here.
 */
export function fileGaps(local: AppData, file: AppData, own: readonly OwnChange[]): FileGaps | null {
  const inFile = new Map(file.invoices.map((invoice) => [invoice.id, invoice]));
  const here = new Set(local.invoices.map((invoice) => invoice.id));
  const undone = undonePlaces(own, local, file);
  const undoneInvoices = new Set(undone.filter(([list]) => list === 'invoices').map(([, id]) => id));

  const missing: string[] = [];
  const different: string[] = [];
  for (const invoice of local.invoices) {
    const other = inFile.get(invoice.id);
    if (!other) missing.push(invoice.number);
    else if (!mayFollow(invoice, other) || undoneInvoices.has(invoice.id)) different.push(invoice.number);
  }
  const other =
    // Nothing in the app removes the supplier.
    (local.supplier !== null && file.supplier === null) ||
    // An undone change of an invoice that is here is named above; the rest includes an invoice deleted here.
    undone.some(([list, id]) => list !== 'invoices' || id === undefined || !here.has(id));
  return missing.length + different.length > 0 || other ? { missing, different, other } : null;
}
