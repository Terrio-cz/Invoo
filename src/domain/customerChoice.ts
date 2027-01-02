import { isValidDic } from '../czech/dic';
import { compactIco } from '../czech/ico';
import { cellText, isFilled } from './csvCell';
import { CUSTOMER_FIELDS, type CustomerColumn, type CustomerField, type CustomerTable } from './customerColumns';
import { importedIco } from './importedIds';

/** What the user said about a field; null: the file does not have it. */
export type ColumnChoices = Partial<Record<CustomerField, number | null>>;

/** A field the user can give a column. */
export interface ColumnSelect {
  field: CustomerField;
  /** The column the field is read from; null for none. */
  column: number | null;
  options: CustomerColumn[];
}

export interface ChosenTable {
  /** The table with the columns as they are read: a column serves one field. */
  table: CustomerTable;
  /** None when there is nothing to pick and the user picked nothing. */
  selects: ColumnSelect[];
}

interface ValueRule {
  field: CustomerField;
  /** Every value of the column has to pass. */
  passes: (text: string) => boolean;
  /** At least one of them has to be a proof. */
  proves: (text: string) => boolean;
  /** Any five digits look like a PSČ, so only where no name is known and the heading says nothing else. */
  isLoose: boolean;
}

function isIco(text: string): boolean {
  const { value, remark } = importedIco(text);
  return value !== '' && (remark === null || remark === 'zerosAdded');
}

const isZip = (text: string) => /^\d{3} ?\d{2}$/.test(text);

/** The fields whose values tell them apart, in the order they take a column. */
const KNOWN_BY_VALUE: readonly ValueRule[] = [
  // With zeros added some PSČ pass the check too (37001), so one IČO has to be written whole.
  { field: 'ico', passes: isIco, proves: (text) => /^\d{8}(?!\d)/.test(compactIco(text)), isLoose: false },
  { field: 'dic', passes: isValidDic, proves: isValidDic, isLoose: false },
  { field: 'zip', passes: isZip, proves: isZip, isLoose: true },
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
 * Which column each field is read from, and which ones the user may pick for it. A choice of the user comes first, then
 * the heading, then values that can be nothing else; each takes only columns the ones before it left. Every field gets a
 * select but those the heading decided.
 */
export function applyChoices(recognised: CustomerTable, choices: ColumnChoices): ChosenTable {
  const filled = recognised.columns.filter(({ heading, sample }) => heading !== '' || sample !== '');
  const indexes = new Set(filled.map(({ index }) => index));
  const own = new Map<CustomerField, number | null>();
  const picked = new Set<number>();
  for (const field of CUSTOMER_FIELDS) {
    const index = choices[field];
    // A column only the other reading of the first row has: the choice waits for it.
    if (index === undefined || (index !== null && (!indexes.has(index) || picked.has(index)))) continue;
    own.set(field, index);
    if (index !== null) picked.add(index);
  }

  const byHeading = (field: CustomerField): readonly (readonly number[])[] => {
    if (field === 'name') return recognised.nameColumns;
    if (field === 'dic') return recognised.dicColumns.map((index) => [index]);
    const index = recognised.found.get(field);
    return index === undefined ? [] : [[index]];
  };
  const reads = new Map<CustomerField, number[][]>();
  for (const field of CUSTOMER_FIELDS) {
    const index = own.get(field);
    const left = byHeading(field).map((entry) => entry.filter((one) => !picked.has(one)));
    const entries = own.has(field) ? [index === null || index === undefined ? [] : [index]] : left;
    reads.set(
      field,
      entries.filter(({ length }) => length > 0),
    );
  }
  const isRead = (field: CustomerField) => (reads.get(field) ?? []).length > 0;
  const houseNumber =
    recognised.houseNumber === null || picked.has(recognised.houseNumber) ? null : recognised.houseNumber;
  const freeColumns = () => {
    const taken = new Set([...[...reads.values()].flat(2), houseNumber]);
    return filled.filter(({ index }) => !taken.has(index));
  };

  const open = CUSTOMER_FIELDS.filter((field) => own.has(field) || !isRead(field));
  // A suggestion may be wrong, so its column can be picked for another field too.
  const pickable = new Set(freeColumns());
  for (const rule of KNOWN_BY_VALUE) {
    const { field, isLoose } = rule;
    if (own.has(field) || isRead(field) || (isLoose && recognised.nameColumns.length > 0)) continue;
    const candidates = freeColumns().filter(({ heading }) => !isLoose || heading === '');
    const match = candidates.find(({ index }) => fits(recognised, index, rule));
    if (match) reads.set(field, [[match.index]]);
  }

  const found = new Map<CustomerField, number>();
  for (const [field, entries] of reads) {
    const index = entries[0]?.[0];
    if (index !== undefined) found.set(field, index);
  }
  const optionsOf = (field: CustomerField) => {
    const column = found.get(field);
    if (field === 'name' && ![...pickable].some(({ index }) => index !== column)) {
      // The name is a must: it may take a column from a field the user did not choose it for.
      return filled.filter(({ index }) => index === column || !picked.has(index));
    }
    return filled.filter((one) => pickable.has(one) || one.index === column);
  };

  const selects = open.map((field) => ({ field, column: found.get(field) ?? null, options: optionsOf(field) }));
  return {
    table: {
      ...recognised,
      nameColumns: reads.get('name') ?? [],
      dicColumns: (reads.get('dic') ?? []).flat(),
      houseNumber,
      found,
      missing: CUSTOMER_FIELDS.filter((field) => !found.has(field)),
      unused: freeColumns(),
    },
    // Also without an option left: a select must not vanish under the hand that just chose in it.
    selects: own.size > 0 || selects.some(({ options }) => options.length > 0) ? selects : [],
  };
}
