import { cleanText } from './importedText';

/** The columns the import reads, by their lower-case name. */
const REQUIRED = [
  'proforma',
  'partial proforma',
  'number',
  'variable symbol',
  'your name',
  'your street',
  'your city',
  'your zip',
  'your registration no',
  'your vat no',
  'client name',
  'client street',
  'client city',
  'client zip',
  'client country',
  'client registration no',
  'client vat no',
  'subject',
  'status',
  'issued on',
  'taxable fulfillment due',
  'due on',
  'sent at',
  'paid on',
  'cancelled at',
  'bank account',
  'iban',
  'payment method',
  'currency',
  'transferred tax liability',
  'subtotal',
  'total',
  'remaining amount',
  'vat',
  'rounding adjustment',
] as const;

type OptionalColumn =
  'your street2' | 'client street2' | 'due' | 'reminder sent at' | 'payment method human' | 'related' | 'tax document';

export type FakturoidColumn = (typeof REQUIRED)[number] | OptionalColumn;

export interface FakturoidRow {
  /** As a spreadsheet numbers it, the heading being row 1. */
  line: number;
  /** False for a row with more or fewer cells than the heading: its values may be shifted. */
  whole: boolean;
  /** The cleaned value; blank for an optional column the file does not have. */
  read: (column: FakturoidColumn) => string;
}

export const FAKTUROID_LIMITS = { maxRows: 20_000, maxColumns: 200, maxCell: 10_000 } as const;

const NAMED = 3;
const NOT_FAKTUROID =
  'Tohle není export faktur z Fakturoidu. Stáhni si ve Fakturoidu export faktur a vyber stažený soubor.';

/** The rows of an invoice export, read by column name, so the order of the columns does not matter. */
export function readFakturoidExport(table: readonly (readonly string[])[]): FakturoidRow[] {
  const [head = [], ...body] = table;
  const columns = new Map<string, number>();
  const repeated = new Set<string>();
  head.forEach((cell, index) => {
    const name = cleanText(cell).toLowerCase();
    if (columns.has(name)) repeated.add(name);
    else columns.set(name, index);
  });
  const missing = REQUIRED.filter((name) => !columns.has(name));
  // Names help only when Fakturoid changed its export; another file altogether just lacks everything.
  if (missing.length * 2 > REQUIRED.length) throw new Error(NOT_FAKTUROID);
  const quote = (names: readonly string[]) =>
    names
      .slice(0, NAMED)
      .map((name) => `„${name}“`)
      .join(', ');
  if (missing.length > 0) throw new Error(`${NOT_FAKTUROID} (V souboru chybí ${quote(missing)}.)`);
  const twice = REQUIRED.filter((name) => repeated.has(name));
  if (twice.length > 0) throw new Error(`${NOT_FAKTUROID} (V souboru je dvakrát ${quote(twice)}.)`);
  if (body.length === 0) {
    throw new Error('V souboru není žádná faktura. Stáhni si ve Fakturoidu export faktur znovu a vyber ho.');
  }
  return body.map((cells, index) => {
    // The plan is made again with every change of the stored data, so each cell is cleaned only once.
    const cleaned: (string | undefined)[] = [];
    return {
      line: index + 2,
      whole: cells.length === head.length,
      read: (column) => {
        const at = columns.get(column);
        return at === undefined ? '' : (cleaned[at] ??= cleanText(cells[at] ?? ''));
      },
    };
  });
}
