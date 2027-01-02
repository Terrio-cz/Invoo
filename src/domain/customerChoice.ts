import { isValidDic } from '../czech/dic';
import { compactIco } from '../czech/ico';
import { cellText, isFilled } from './csvCell';
import type { ChosenColumns, CustomerField, CustomerTable } from './customerColumns';
import { importedIco } from './importedIds';

/** What the user said about the fields that were not recognised; null: the file does not have it. */
export type ColumnChoices = Partial<Record<CustomerField, number | null>>;

function isIco(text: string): boolean {
  const { value, remark } = importedIco(text);
  return value !== '' && (remark === null || remark === 'zerosAdded');
}

interface ValueRule {
  field: CustomerField;
  /** Every value of the column has to pass. */
  passes: (text: string) => boolean;
  /** At least one of them has to be a proof. */
  proves: (text: string) => boolean;
}

const isZip = (text: string) => /^\d{3} ?\d{2}$/.test(text);

/** The fields whose values tell them apart, in the order they take a column. */
const KNOWN_BY_VALUE: readonly ValueRule[] = [
  // With zeros added some PSČ pass the check too (37001), so one IČO has to be written whole.
  { field: 'ico', passes: isIco, proves: (text) => /^\d{8}(?!\d)/.test(compactIco(text)) },
  { field: 'dic', passes: isValidDic, proves: isValidDic },
  { field: 'zip', passes: isZip, proves: isZip },
];

/** Whether the values of the column make it the field of the rule; ends at the first one that does not pass. */
function fits({ body }: CustomerTable, index: number, { passes, proves }: ValueRule): boolean {
  let proven = false;
  for (const row of body) {
    const cell = row[index] ?? '';
    const text = isFilled(cell) ? cellText(cell) : '';
    if (text === '') continue;
    if (!passes(text)) return false;
    proven ||= proves(text);
  }
  return proven;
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
  for (const rule of KNOWN_BY_VALUE) {
    const { field } = rule;
    if (!table.missing.includes(field) || choices[field] === null || columns[field] !== undefined) continue;
    const taken = Object.values(columns);
    const match = table.unused.find(({ index }) => !taken.includes(index) && fits(table, index, rule));
    if (match) columns[field] = match.index;
  }
  return columns;
}
