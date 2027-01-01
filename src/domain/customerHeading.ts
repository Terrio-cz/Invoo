import { cellText, isFilled } from './csvCell';
import { columnWord, headingKey, isKindWord } from './customerWords';
import { endsWithLegalForm, isLegalForm } from './legalForm';

type Rows = readonly (readonly string[])[];

const MAX_TITLE_ROWS = 9;

/** A PSČ, an IČO or a phone number: no heading has one. */
const hasLongNumber = (text: string) => /\d{5}/.test(text.replace(/\s/g, ''));

/** Two known columns and no value among the unknown ones. */
function isSureHeading(row: readonly string[]): boolean {
  const words = row.map((cell) => columnWord(headingKey(cell)));
  if (new Set(words.flatMap((word) => word?.role ?? [])).size < 2) return false;
  return !row.some((cell, index) => !words[index] && hasLongNumber(cellText(cell)));
}

/** Differs from the rows below in every way a heading does: words in all the columns with data, digits only below. */
function differsFromData(first: readonly string[], cells: readonly string[], below: Rows): boolean {
  if (cells.filter((cell) => cell !== '').length < 2 || cells.some((cell) => /\d/.test(cell))) return false;
  if (below.some((row) => row.some((cell, index) => !isFilled(first[index] ?? '') && isFilled(cell)))) return false;
  return below.some((row) => row.some((cell) => /\d/.test(cell)));
}

/** A list of names alone; "Ukázka, s.r.o." without quotes is still one name. */
function isListOfNames(rows: Rows): boolean {
  return rows.every((row) => row.filter((cell) => isFilled(cell) && !isLegalForm(cell)).length <= 1);
}

/** A first row without two known columns. Taking a customer for a heading would lose them, so a doubt means data. */
function isLikelyHeading(rows: Rows): boolean {
  const first = rows[0] ?? [];
  const cells = first.map(cellText);
  if (cells.some((cell) => isLegalForm(cell) || endsWithLegalForm(cell))) return false;
  if (differsFromData(first, cells, rows.slice(1))) return true;
  const known = first.map(headingKey).filter((key) => columnWord(key) !== undefined);
  if (known.length === 0) return false;
  if (known.some((key) => !isKindWord(key)) && !cells.some(hasLongNumber)) return true;
  return isListOfNames(rows);
}

/**
 * Which of the rows, none of them blank, is the heading; null when the first one is a customer already. Titles with one
 * filled cell may stand above a heading with two known columns.
 */
export function findHeading(rows: Rows): number | null {
  for (const [index, row] of rows.slice(0, MAX_TITLE_ROWS + 1).entries()) {
    if (isSureHeading(row)) return index;
    if (row.filter(isFilled).length > 1) break;
  }
  return isLikelyHeading(rows) ? 0 : null;
}
