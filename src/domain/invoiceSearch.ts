import type { Invoice } from './invoice';
import { formatCzk } from './money';

// The first group starts at 1–9 so that "09 001" stays two words and still finds 2026-09-001.
const THOUSANDS = /\b([1-9]\d{0,2})((?:\s\d{3})+)(?!\d)/g;

/** Text and query go through the same fold, so "Český" meets "cesky" and "12 500" meets "12500". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(THOUSANDS, (_match, head: string, groups: string) => head + groups.replace(/\s/g, ''));
}

/** Everything an invoice is found by. Fields are folded apart, so digit groups never join across two of them. */
export function invoiceSearchText(invoice: Invoice, totalCents: number): string {
  const amount = formatCzk(totalCents);
  return [
    invoice.number,
    invoice.customer.name,
    invoice.customer.ico,
    ...invoice.items.map((item) => item.description),
    amount,
    amount.replace(',', '.'),
  ]
    .map(fold)
    .join('\n');
}

/** Every word of the query must appear somewhere; a blank query matches everything. */
export function matchesSearch(searchText: string, query: string): boolean {
  return fold(query)
    .split(/\s+/)
    .every((word) => searchText.includes(word));
}
