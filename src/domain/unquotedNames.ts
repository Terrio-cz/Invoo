import { isFilled } from './csvCell';
import { columnWord, headingKey, type ColumnRole } from './customerWords';
import { isLegalForm } from './legalForm';

type Row = readonly string[];

/**
 * What a legal form alone in a cell of a column is: `own` in a column of legal forms, `name` where it can only be the
 * end of the name before it.
 */
type FormPlace = 'own' | 'name' | undefined;

const LEGAL_FORM_HEADINGS = new Set(['pravni forma', 'forma', 'legal form']);

// A company may stand in a column for people too.
const NAME_ROLES: ReadonlySet<ColumnRole | undefined> = new Set(['name', 'person', 'firstName', 'surname']);

const joined = (name: string, form: string) => `${name.trim()}, ${form.trim()}`;

const shortest = (rows: readonly Row[]) => rows.reduce((least, row) => Math.min(least, row.length), Infinity);

/** What stood behind an unquoted comma: the " Jan" of "Vzorný, Jan". */
const startsWithSpace = (cell: string) => cell.startsWith(' ') && isFilled(cell);

/**
 * Puts "Ukázka", "s.r.o." together and moves the rest to the left: in a row longer than `length` until it fits, and in
 * any row where the form stands in a `name` place. In a column of legal forms only the first of two forms in a row
 * belongs to the name.
 */
function withWholeNames(row: Row, length: number, places: readonly FormPlace[]): Row {
  if (row.length <= length && !places.includes('name')) return row;
  const cells = [...row];
  let index = 1;
  while (index < cells.length) {
    const name = cells[index - 1] ?? '';
    const form = cells[index] ?? '';
    const place = places[index];
    const ownCell = place === 'own' && !isLegalForm(cells[index + 1] ?? '');
    const belongsToName = place === 'name' || (cells.length > length && !ownCell);
    if (belongsToName && isLegalForm(form) && isFilled(name)) cells.splice(index - 1, 2, joined(name, form));
    else index += 1;
  }
  return cells;
}

/**
 * Leaves out the blank cells every row has behind the heading, they mean nothing. Not where a cell starts with a space
 * and no heading does: a comma cut a name there, so the blank cell may be the last column and the rows have shifted.
 */
function withoutSpareCells(rows: readonly Row[], heading: Row): readonly Row[] {
  const extra = shortest(rows) - heading.length;
  if (extra <= 0 || rows.some((row) => row.slice(-extra).some(isFilled))) return rows;
  if (!heading.some(startsWithSpace) && rows.some((row) => row.some(startsWithSpace))) return rows;
  return rows.map((row) => row.slice(0, -extra));
}

/**
 * Repairs the names an unquoted comma cut in two. A row that is longer than the heading afterwards has shifted values.
 */
export function rowsUnderHeading(rows: readonly Row[], heading: Row): readonly Row[] {
  const width = heading.length;
  if (width === 1) {
    return rows.map((row) => {
      if (row.length <= 1) return row;
      const parts = row.filter(isFilled).map((cell) => cell.trim());
      return [parts.join(', ')];
    });
  }

  const kept = withoutSpareCells(rows, heading);
  const someTooLong = kept.some((row) => row.length > width);
  const keys = heading.map(headingKey);
  const places = keys.map((key, index): FormPlace => {
    if (LEGAL_FORM_HEADINGS.has(key)) return 'own';
    const role = columnWord(key)?.role;
    // Right behind the name it is the rest of the name: no town, street, PSČ, IČO or DIČ is a legal form. A surname
    // may be one: "Ukázka" and "s.r.o." typed into two columns, or the initials "K.S.".
    if (role)
      return !NAME_ROLES.has(role) && NAME_ROLES.has(columnWord(keys[index - 1] ?? '')?.role) ? 'name' : undefined;
    const holdsForms = someTooLong && kept.some((row) => row.length <= width && isLegalForm(row[index] ?? ''));
    return holdsForms ? 'own' : undefined;
  });
  return withoutSpareCells(
    kept.map((row) => withWholeNames(row, width, places)),
    heading,
  );
}

/**
 * The columns with legal forms and blanks only, neighbours together: "s.r.o.", "v likvidaci" are two cells. A column
 * the shortest row does not reach is none, only the rest of some names.
 */
function formColumnsOf(rows: readonly Row[]): number[][] {
  const onlyForms: (boolean | undefined)[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (onlyForms[index] !== false && isFilled(cell)) onlyForms[index] = isLegalForm(cell);
    });
  }
  const groups: number[][] = [];
  onlyForms.slice(0, shortest(rows)).forEach((only, index) => {
    if (!only || index === 0) return;
    if (onlyForms[index - 1] && index > 1) groups[groups.length - 1]?.push(index);
    else groups.push([index]);
  });
  return groups;
}

/**
 * Repairs names with an unquoted comma where no heading tells the number of columns. Columns of legal forms go into
 * the one before them and stay blank, so nothing shifts; elsewhere the shortest row tells which rows are too long.
 */
export function rowsWithoutHeading(rows: readonly Row[]): readonly Row[] {
  const formColumns = formColumnsOf(rows);
  const length = shortest(rows);
  return rows.map((row) => {
    const cells = [...row];
    for (const columns of formColumns) {
      const [first = 0] = columns;
      const name = cells[first - 1] ?? '';
      const forms = columns.map((index) => cells[index] ?? '').filter(isFilled);
      if (!isFilled(name) || forms.length === 0) continue;
      cells[first - 1] = [name, ...forms].map((part) => part.trim()).join(', ');
      cells.fill('', first, first + columns.length);
    }
    return withWholeNames(cells, length, []);
  });
}
