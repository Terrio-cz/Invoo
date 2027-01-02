export interface CsvOptions {
  /** Known in advance; otherwise a `sep=` line or the most frequent one of the first row decides. */
  separator?: string;
  /** Not counting the first row, the heading. */
  maxRows: number;
  maxColumns: number;
  maxCell: number;
}

const SEPARATORS = [',', ';', '\t'];
const SEP_LINE = /^sep=([,;\t])(?:\r\n|\r|\n|$)/i;

const rows = new Intl.NumberFormat('cs-CZ');

function damaged(row: number): never {
  throw new Error(`Soubor je na řádku ${row} poškozený. Ulož ho znovu jako CSV, nebo vyber jiný soubor.`);
}

/** The separator used most in the first row, outside quotes; a comma when there is none. */
function detectSeparator(text: string): string {
  const counts = new Map(SEPARATORS.map((separator) => [separator, 0]));
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/**
 * A separated text file (RFC 4180: quoted cells, doubled quotes, line breaks inside quotes) as rows of cells. Accepts
 * CRLF, LF and CR and a byte order mark, and leaves blank lines out. An unquoted `="00001121"`, written so that a
 * spreadsheet keeps the zeros, is the text inside. Throws a Czech message for a damaged file and as
 * soon as a limit is passed; the scan is linear.
 */
export function parseCsv(source: string, options: CsvOptions): string[][] {
  if (source.includes('\u0000')) {
    throw new Error('Tenhle soubor neobsahuje tabulku. Zkontroluj, že vybíráš správný soubor, a zkus to znovu.');
  }
  let text = source.startsWith('\ufeff') ? source.slice(1) : source;
  const sepLine = SEP_LINE.exec(text);
  if (sepLine) text = text.slice(sepLine[0].length);
  const separator = options.separator ?? sepLine?.[1] ?? detectSeparator(text);

  const result: string[][] = [];
  let row: string[] = [];
  let at = 0;
  let blankRows = 0;
  /** As the user sees it in the spreadsheet, blank rows included. */
  const line = () => result.length + blankRows + 1;

  const checkCell = (length: number) => {
    if (length > options.maxCell) {
      throw new Error(`Na řádku ${line()} je příliš dlouhý text. Zkontroluj, že vybíráš správný soubor.`);
    }
  };

  /** Reads the cell at `at` and leaves `at` on what follows it. */
  const readCell = (): string => {
    if (text.startsWith('="', at)) {
      const start = at + 2;
      const end = text.indexOf('"', start);
      const value = text.slice(start, Math.max(start, end));
      if (end < 0 || value.includes(separator) || /[\r\n]/.test(value)) damaged(line());
      checkCell(value.length);
      at = end + 1;
      return value;
    }
    if (text[at] !== '"') {
      const start = at;
      while (at < text.length) {
        const ch = text[at];
        if (ch === separator || ch === '\n' || ch === '\r') break;
        if (ch === '"') damaged(line());
        at += 1;
      }
      checkCell(at - start);
      return text.slice(start, at);
    }
    let value = '';
    for (;;) {
      const end = text.indexOf('"', at + 1);
      if (end < 0) damaged(line());
      value += text.slice(at + 1, end);
      checkCell(value.length);
      at = end + 1;
      if (text[at] !== '"') return value;
      value += '"';
    }
  };

  const endRow = () => {
    const blank = row.length === 1 && row[0]?.trim() === '';
    if (blank) {
      blankRows += 1;
    } else {
      if (result.length > options.maxRows) {
        throw new Error(`Soubor má víc než ${rows.format(options.maxRows)} řádků. Vyber menší soubor.`);
      }
      result.push(row);
    }
    row = [];
  };

  while (at < text.length) {
    row.push(readCell());
    if (row.length > options.maxColumns) {
      throw new Error(`Na řádku ${line()} je příliš mnoho údajů. Zkontroluj, že vybíráš správný soubor.`);
    }
    const next = text[at];
    if (next === separator) {
      at += 1;
      // A separator at the very end of the file still opens one more, empty cell.
      if (at === text.length) row.push('');
    } else if (next === '\r' || next === '\n') {
      at += next === '\r' && text[at + 1] === '\n' ? 2 : 1;
      endRow();
    } else if (next !== undefined) {
      damaged(line());
    }
  }
  if (row.length > 0) endRow();
  if (result.length === 0) throw new Error('Soubor je prázdný. Vyber jiný soubor.');
  return result;
}
