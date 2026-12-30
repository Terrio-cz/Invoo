import { isIsoDate } from './dates';
import { centsToInput } from './money';

/** A bare string is always treated as user text, so a forgotten wrapper fails safe. */
export type CsvCell = string | { cents: number } | { isoDate: string };

// A spreadsheet trims leading blanks and quotes before it decides that a cell is a formula.
const FORMULA = /^[\s'"]*[=+\-@＝＋－＠]/;
// Text a spreadsheet may read as a number, a date or a truth value: judged by its start, wider than needed on purpose.
const CONVERTIBLE = /^(?:[\d.,(−\p{Sc}]|kč\s*\d|(?:pravda|nepravda|true|false|[ivx]+[\s./-]+\d+)$)/iu;
// Excel shows 12 and more digits in scientific notation.
const PLAIN = /^(0|[1-9]\d{0,10})$/;

function textCell(value: string): string {
  const clean = value.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim();
  if (FORMULA.test(clean)) return `'${clean}`;
  if (PLAIN.test(clean)) return clean;
  // The invisible tab keeps the cell text in Excel and LibreOffice.
  return CONVERTIBLE.test(clean) ? `\t${clean}` : clean;
}

function cellValue(cell: CsvCell): string {
  if (typeof cell === 'string') return textCell(cell);
  if ('cents' in cell) return centsToInput(cell.cents);
  return isIsoDate(cell.isoDate) ? cell.isoDate : textCell(cell.isoDate);
}

function quoted(value: string): string {
  return /[";,\t\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** A CSV file for Czech Excel and LibreOffice: UTF-8 BOM, semicolons, CRLF, decimal comma. */
export function csvFile(rows: readonly (readonly CsvCell[])[]): string {
  return `\ufeff${rows.map((row) => `${row.map((cell) => quoted(cellValue(cell))).join(';')}\r\n`).join('')}`;
}
