import type { Invoice } from './invoice';
import { formatCzk } from './money';

// The first group starts at 1–9 so that "09 001" stays two words and still finds 2026-09-001.
const THOUSANDS = /\b([1-9]\d{0,2})((?:\s\d{3})+)(?!\d)/g;

/** Text and query go through the same fold, so "Český" meets "cesky" and "12 500" meets "12500". */
function fold(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      // "500,-" and "500Kč" are the amount 500.
      .replace(/(\d),(?:--?|–)(?!\d)/g, '$1')
      .replace(/(\d)(?=kc\b)/g, '$1 ')
      .replace(THOUSANDS, (_match, head: string, groups: string) => head + groups.replace(/\s/g, ''))
  );
}

/** Everything an invoice is found by, a credit note also by the number of its invoice. Fields are folded apart, so digit groups never join across two of them. */
export function invoiceSearchText(invoice: Invoice, totalCents: number): string {
  const amount = formatCzk(totalCents);
  const numbers = [invoice.number, ...(invoice.creditOf ? [invoice.creditOf.number] : [])];
  return [
    ...numbers,
    // Spaced too: "10 001" is folded into one word in the query, so it has to be one here as well.
    ...numbers.map((number) => number.replace(/\D+/g, ' ')),
    ...(invoice.creditOf ? ['dobropis'] : []),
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
