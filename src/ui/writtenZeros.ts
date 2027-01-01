import type { InvoiceItem } from '../domain/invoice';
import { LIMITS } from '../domain/limits';
import { own } from '../storage/untrustedJson';
import { readTab, writeTab } from './tabStorage';

const KEY = 'invoo.writtenZeros';

// By the name too: a row the landing sentence or another tab has filled anew keeps its id.
const markOf = (item: InvoiceItem): string => JSON.stringify([item.id, item.description.trim()]);

/**
 * Tells the rows of the new invoice whose price of 0 somebody wrote. The draft stores a price nobody wrote as 0 too,
 * so a 0 without a mark here is an empty price.
 */
export function readWrittenZeros(): (item: InvoiceItem) => boolean {
  const record = readTab(KEY);
  const stored = record && own(record, 'rows');
  const marks = Array.isArray(stored) && stored.length <= LIMITS.itemsPerInvoice ? (stored as unknown[]) : [];
  return (item) => marks.includes(markOf(item));
}

/** The rows with a written 0, as the draft stores them. */
export function writeWrittenZeros(items: readonly InvoiceItem[]): void {
  writeTab(KEY, items.length ? { rows: items.map(markOf) } : null);
}
