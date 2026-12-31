import type { Invoice } from './invoice';

export type InvoiceSortKey = 'number' | 'issueDate' | 'dueDate' | 'total';

export interface InvoiceSort {
  key: InvoiceSortKey;
  direction: 'asc' | 'desc';
}

/** Highest number first. */
export const DEFAULT_SORT: InvoiceSort = { key: 'number', direction: 'desc' };

interface SortableRow {
  invoice: Invoice;
  total: number;
}

// Numeric, so that …-1000 comes after …-999.
const collator = new Intl.Collator('cs', { numeric: true });

export function compareInvoiceNumbers(a: string, b: string): number {
  return collator.compare(a, b);
}

const COMPARE: Record<InvoiceSortKey, (a: SortableRow, b: SortableRow) => number> = {
  number: (a, b) => compareInvoiceNumbers(a.invoice.number, b.invoice.number),
  issueDate: (a, b) => collator.compare(a.invoice.issueDate, b.invoice.issueDate),
  dueDate: (a, b) => collator.compare(a.invoice.dueDate, b.invoice.dueDate),
  total: (a, b) => a.total - b.total,
};

/**
 * A sorted copy. Equal values keep their stored order in both directions; a missing date goes last in both.
 */
export function sortInvoices<T extends SortableRow>(rows: readonly T[], { key, direction }: InvoiceSort): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === 'issueDate' || key === 'dueDate') {
      const missing = Number(a.invoice[key] === '') - Number(b.invoice[key] === '');
      if (missing !== 0) return missing;
    }
    return sign * COMPARE[key](a, b);
  });
}
