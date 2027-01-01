import { isFilled } from './csvCell';
import { columnWord } from './customerWords';
import { isLegalForm } from './legalForm';

type Row = readonly string[];

const LEGAL_FORM_HEADINGS = new Set(['pravni forma', 'legal form']);

const joined = (name: string, form: string) => `${name.trim()}, ${form.trim()}`;

const shortest = (rows: readonly Row[]) => rows.reduce((least, row) => Math.min(least, row.length), Infinity);

/**
 * Puts "Ukázka", "s.r.o." together and moves the rest to the left, until the row has the right length. In a column of
 * legal forms only the first of two forms in a row belongs to the name.
 */
function shifted(row: Row, length: number, isFormColumn: (index: number) => boolean): Row {
  const cells = [...row];
  let index = 1;
  while (index < cells.length && cells.length > length) {
    const name = cells[index - 1] ?? '';
    const form = cells[index] ?? '';
    const ownCell = isFormColumn(index) && !isLegalForm(cells[index + 1] ?? '');
    if (isLegalForm(form) && isFilled(name) && !ownCell) cells.splice(index - 1, 2, joined(name, form));
    else index += 1;
  }
  return cells;
}

/**
 * Repairs the rows a name with an unquoted comma made longer than the heading. What is still longer afterwards has
 * shifted values. Blank cells that every row has behind the heading mean nothing and are left out.
 */
export function rowsUnderHeading(rows: readonly Row[], headingKeys: readonly string[]): readonly Row[] {
  const width = headingKeys.length;
  if (rows.every((row) => row.length <= width)) return rows;
  if (width === 1)
    return rows.map((row) => [
      row
        .filter(isFilled)
        .map((cell) => cell.trim())
        .join(', '),
    ]);

  const formColumns = headingKeys.map(
    (key, index) =>
      LEGAL_FORM_HEADINGS.has(key) ||
      (!columnWord(key) && rows.some((row) => row.length <= width && isLegalForm(row[index] ?? ''))),
  );
  const repaired = rows.map((row) => shifted(row, width, (index) => formColumns[index] ?? false));
  const extra = shortest(repaired) - width;
  if (extra <= 0 || repaired.some((row) => row.slice(-extra).some(isFilled))) return repaired;
  return repaired.map((row) => row.slice(0, -extra));
}

/** The columns with legal forms and blanks only. */
function formColumnsOf(rows: readonly Row[]): number[] {
  const onlyForms: (boolean | undefined)[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (onlyForms[index] !== false && isFilled(cell)) onlyForms[index] = isLegalForm(cell);
    });
  }
  return [...onlyForms.entries()].flatMap(([index, only]) => (only && index > 0 ? [index] : []));
}

/**
 * Repairs names with an unquoted comma where no heading tells the number of columns. A column of legal forms goes into
 * the one before it and stays blank, so nothing shifts; elsewhere the shortest row tells which rows are too long.
 */
export function rowsWithoutHeading(rows: readonly Row[]): readonly Row[] {
  const formColumns = formColumnsOf(rows);
  const length = shortest(rows);
  return rows.map((row) => {
    const cells = [...row];
    for (const index of formColumns) {
      const name = cells[index - 1] ?? '';
      const form = cells[index] ?? '';
      if (isFilled(name) && isFilled(form)) cells.splice(index - 1, 2, joined(name, form), '');
    }
    return shifted(cells, length, () => false);
  });
}
