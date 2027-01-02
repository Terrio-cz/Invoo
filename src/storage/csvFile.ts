import { FILE_TOO_LARGE, LIMITS } from '../domain/limits';

/** What a decoder puts in place of bytes that are no letter. */
const LOST_LETTER = '\ufffd';

async function bytesOf(file: Blob, tooLargeAdvice: string): Promise<Uint8Array<ArrayBuffer>> {
  if (file.size > LIMITS.fileBytes) throw new Error(`${FILE_TOO_LARGE} ${tooLargeAdvice}`);
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error('Soubor se nepodařilo přečíst. Vyber ho prosím znovu.');
  }
}

/** The text of UTF-8 bytes, null when they are something else. */
function utf8Text(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * The text of a table file. Only UTF-8 is read: guessing another encoding could store garbled names unnoticed. Throws a
 * Czech message, for a file over the size limit before reading it.
 */
export async function readCsvText(file: Blob): Promise<string> {
  const text = utf8Text(await bytesOf(file, 'Vyber menší soubor, třeba jen za jeden rok.'));
  if (text === null) {
    throw new Error(
      'Soubor nejde správně přečíst, nejspíš ho uložil jiný program, třeba Excel. ' +
        'Stáhni si ho znovu a vyber ho rovnou, bez otevírání.',
    );
  }
  return text;
}

// The first bytes of a ZIP (.xlsx) and of an older Office file (.xls).
const WORKBOOK_STARTS = [
  [0x50, 0x4b, 0x03, 0x04],
  [0xd0, 0xcf, 0x11, 0xe0],
];
// Some programs write a web page or XML and name it .xls; Excel opens it like a workbook.
const MARKUP_START = /^<(?:!doctype html|html|table|\?xml)\b/i;

const SAVE_AS_UTF8 = 'Otevři ho v Excelu, dej Uložit jako a vyber typ CSV UTF-8.';

/** Throws what to do with a file that is no CSV, whatever its name says. */
function refuseOtherFiles(bytes: Uint8Array): void {
  const start = new TextDecoder().decode(bytes.subarray(0, 1000)).trimStart();
  if (start.startsWith('%PDF-')) throw new Error('Tohle není tabulka. Vyber soubor CSV.');
  const isWorkbook = WORKBOOK_STARTS.some((known) => known.every((byte, index) => bytes[index] === byte));
  if (isWorkbook || MARKUP_START.test(start)) throw new Error(`Tohle je sešit Excelu. ${SAVE_AS_UTF8}`);
}

/**
 * Whether bytes that are no valid UTF-8 were meant to be: as UTF-8 they still give more letters than errors. In another
 * encoding hardly any two bytes make a letter.
 */
function isDamagedUtf8(bytes: Uint8Array): boolean {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return true;
  let letters = 0;
  let errors = 0;
  for (const character of new TextDecoder().decode(bytes)) {
    if (character === LOST_LETTER) errors += 1;
    else if (character > '\u007f' && /\p{L}/u.test(character)) letters += 1;
  }
  return letters > errors;
}

export interface CustomerCsvText {
  text: string;
  /** The encoding was guessed or letters were lost before: nothing but a look at the names tells. */
  unsureLetters: boolean;
}

/** The text of a customer list, which mostly comes from Excel. Throws a Czech message that says what to do in Excel. */
export async function readCustomerCsvText(file: Blob): Promise<CustomerCsvText> {
  const bytes = await bytesOf(file, 'Vyber menší soubor.');
  refuseOtherFiles(bytes);
  const utf8 = utf8Text(bytes);
  if (utf8 !== null) return { text: utf8, unsureLetters: utf8.includes(LOST_LETTER) };
  // As the Czech Excel saves a CSV. A zero byte or one windows-1250 has no letter for is yet another encoding.
  const text = new TextDecoder('windows-1250').decode(bytes);
  if (isDamagedUtf8(bytes) || text.includes('\u0000') || /[\u0080-\u009f]/.test(text)) {
    throw new Error(`Soubor nejde správně přečíst. ${SAVE_AS_UTF8}`);
  }
  return { text, unsureLetters: true };
}
