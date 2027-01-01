import { isCreditNote, type Invoice } from './invoice';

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

type DatedInvoice = Pick<Invoice, 'issueDate' | 'number'> & Partial<Pick<Invoice, 'savedAt'>>;

// Numeric, so that …-1000 comes after …-999.
const collator = new Intl.Collator('cs', { numeric: true });

export function compareInvoiceNumbers(a: string, b: string): number {
  return collator.compare(a, b);
}

/**
 * Which of two invoices is newer: by issue date, then number, then the time it was saved; positive when `a` is. A number
 * alone does not tell, as series of different forms can follow each other (FV2019-012, then 2026-0012).
 */
export function compareInvoiceAge(a: DatedInvoice, b: DatedInvoice): number {
  if (a.issueDate !== b.issueDate) return a.issueDate > b.issueDate ? 1 : -1;
  const byNumber = compareInvoiceNumbers(a.number, b.number);
  if (byNumber !== 0) return byNumber;
  const [savedA, savedB] = [a.savedAt ?? '', b.savedAt ?? ''];
  return savedA === savedB ? 0 : savedA > savedB ? 1 : -1;
}

/** A credit note stands next to the invoice it corrects, after it in ascending order. */
function compareInSeries(a: Invoice, b: Invoice): number {
  return (
    compareInvoiceNumbers(a.creditOf?.number ?? a.number, b.creditOf?.number ?? b.number) ||
    Number(isCreditNote(a)) - Number(isCreditNote(b)) ||
    compareInvoiceNumbers(a.number, b.number)
  );
}

const COMPARE: Record<InvoiceSortKey, (a: SortableRow, b: SortableRow) => number> = {
  number: (a, b) => compareInSeries(a.invoice, b.invoice),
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
