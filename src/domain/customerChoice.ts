import { isValidDic } from '../czech/dic';
import { cellText, isFilled } from './csvCell';
import type { ChosenColumns, CustomerField, CustomerTable } from './customerColumns';
import { importedIco } from './importedIds';

/** What the user said about the fields that were not recognised; null: the file does not have it. */
export type ColumnChoices = Partial<Record<CustomerField, number | null>>;

function isIco(text: string): boolean {
  const { value, remark } = importedIco(text);
  return value !== '' && (remark === null || remark === 'zerosAdded');
}

/** The fields whose values tell them apart, in the order they take a column. */
const KNOWN_BY_VALUE: readonly (readonly [CustomerField, (text: string) => boolean])[] = [
  ['ico', isIco],
  ['dic', isValidDic],
  ['zip', (text) => /^\d{3} ?\d{2}$/.test(text)],
];

/** Whether the column has values and all of them pass; ends at the first one that does not. */
function holdsOnly({ body }: CustomerTable, index: number, passes: (text: string) => boolean): boolean {
  let any = false;
  for (const row of body) {
    const cell = row[index] ?? '';
    const text = isFilled(cell) ? cellText(cell) : '';
    if (text === '') continue;
    if (!passes(text)) return false;
    any = true;
  }
  return any;
}

/**
 * The columns to read the unrecognised fields from: what the user chose, else the leftmost free column whose values
 * can be nothing else. A choice about a field recognised under this heading, or a column it does not have, waits.
 */
export function chosenColumns(table: CustomerTable, choices: ColumnChoices): ChosenColumns {
  const columns: ChosenColumns = {};
  for (const field of table.missing) {
    const index = choices[field];
    if (typeof index === 'number' && index < table.columns.length) columns[field] = index;
  }
  for (const [field, passes] of KNOWN_BY_VALUE) {
    if (!table.missing.includes(field) || choices[field] === null || columns[field] !== undefined) continue;
    const taken = Object.values(columns);
    const match = table.unused.find(({ index }) => !taken.includes(index) && holdsOnly(table, index, passes));
    if (match) columns[field] = match.index;
  }
  return columns;
}
