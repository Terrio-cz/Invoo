import { cellText, isFilled } from './csvCell';
import { findHeading } from './customerHeading';
import { columnWord, headingKey, type ColumnRole } from './customerWords';
import { cutText } from './importedText';
import type { Party } from './invoice';
import { rowsUnderHeading, rowsWithoutHeading } from './unquotedNames';

export type CustomerField = keyof Party;

/** Columns the user picked, also instead of the recognised ones. */
export type ChosenColumns = Partial<Record<CustomerField, number>>;

export interface CustomerColumn {
  index: number;
  heading: string;
  /** The first value of the column. */
  sample: string;
}

export interface CustomerTable {
  hasHeading: boolean;
  /** Titles above the heading, left out. */
  aboveHeading: string[];
  columns: CustomerColumn[];
  /** In order of preference, the first one filled in names the customer; a first name and a surname are one entry. */
  nameColumns: number[][];
  /** In order of preference, the first one filled in is the DIČ: a Slovak list has an IČ DPH and a DIČ. */
  dicColumns: number[];
  houseNumber: number | null;
  found: ReadonlyMap<CustomerField, number>;
  missing: CustomerField[];
  unused: CustomerColumn[];
  /** A row longer than `columns` has values in wrong places. */
  body: readonly (readonly string[])[];
}

export const CUSTOMER_LIMITS = { maxRows: 20_000, maxColumns: 200, maxCell: 10_000 } as const;

const FIELDS: readonly CustomerField[] = ['name', 'street', 'city', 'zip', 'ico', 'dic'];

const SHOWN_TEXT = 40;

/** The first value of each column, nothing behind the last column with one. */
function firstValues(rows: CustomerTable['body']): string[] {
  const values: string[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (!values[index] && isFilled(cell)) values[index] = cellText(cell);
    });
  }
  return Array.from(values, (value) => value ?? '');
}

/** The columns of each role: the preferred word first, then from the left. */
function columnsByRole(keys: readonly string[]): Map<ColumnRole, number[]> {
  const known = keys.flatMap((key, index) => {
    const word = columnWord(key);
    return word ? [{ ...word, index }] : [];
  });
  known.sort((one, other) => one.rank - other.rank || one.index - other.index);
  const columns = new Map<ColumnRole, number[]>();
  for (const { role, index } of known) columns.set(role, [...(columns.get(role) ?? []), index]);
  return columns;
}

/**
 * What the columns of a customer list mean. `heading` overrules the guess about the first row: false makes it a
 * customer, true a heading. Throws the Czech reason when the file is no customer list.
 */
export function recogniseCustomerColumns(table: readonly (readonly string[])[], heading?: boolean): CustomerTable {
  const rows = table.filter((row) => row.some(isFilled));
  const guess = heading === false ? null : findHeading(rows);
  const headingRow = heading === true ? (guess ?? 0) : guess;
  const keys = (rows[headingRow ?? 0] ?? []).map(headingKey);
  if (keys.includes('client name') && keys.includes('your name')) {
    throw new Error(
      'Tohle je export faktur z Fakturoidu. Vyber ho v kartě Import z Fakturoidu, odběratele přidá taky.',
    );
  }

  const hasHeading = headingRow !== null;
  const headingCells = hasHeading ? (rows[headingRow] ?? []) : [];
  const body = hasHeading ? rowsUnderHeading(rows.slice(headingRow + 1), headingCells) : rowsWithoutHeading(rows);
  const values = firstValues(body);
  if (!values.some((value) => value !== '')) {
    throw new Error('V souboru není žádný odběratel. Zkontroluj, že vybíráš správný soubor.');
  }

  const names = hasHeading ? headingCells : values.map(() => '');
  const columns = names.map((name, index) => ({
    index,
    heading: cutText(cellText(name), SHOWN_TEXT),
    sample: cutText(values[index] ?? '', SHOWN_TEXT),
  }));

  const byRole = columnsByRole(hasHeading ? keys : []);
  const best = (role: ColumnRole) => byRole.get(role)?.[0];
  const entry = (...roles: ColumnRole[]) => roles.flatMap((role) => best(role) ?? []);
  const nameColumns = [entry('name'), entry('person'), entry('firstName', 'surname')].filter(
    ({ length }) => length > 0,
  );
  const dicColumns = byRole.get('dic') ?? [];
  const found = new Map<CustomerField, number>();
  for (const field of FIELDS) {
    const index = field === 'name' ? nameColumns[0]?.[0] : best(field);
    if (index !== undefined) found.set(field, index);
  }
  const used = new Set([...byRole].flatMap(([role, indexes]) => (role === 'dic' ? indexes : indexes.slice(0, 1))));

  return {
    hasHeading,
    aboveHeading: rows.slice(0, headingRow ?? 0).map((row) => cellText(row.find(isFilled) ?? '')),
    columns,
    nameColumns,
    dicColumns,
    houseNumber: best('houseNumber') ?? null,
    found,
    missing: FIELDS.filter((field) => !found.has(field)),
    unused: columns.filter((column) => !used.has(column.index) && (column.heading !== '' || column.sample !== '')),
    body: hasHeading ? body : body.map((row) => (row.length > columns.length ? row.slice(0, columns.length) : row)),
  };
}
