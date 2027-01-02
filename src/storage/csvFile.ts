import { FILE_TOO_LARGE, LIMITS } from '../domain/limits';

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

const SAVE_AS_UTF8 = 'Otevři ho v Excelu, dej Uložit jako a vyber typ CSV UTF-8.';

export interface CustomerCsvText {
  text: string;
  /** Not UTF-8, so read as the Czech Excel saves a CSV. Nothing in the file says so: the names need a look. */
  guessed: boolean;
}

/** The text of a customer list, which mostly comes from Excel. Throws a Czech message that says what to do in Excel. */
export async function readCustomerCsvText(file: Blob): Promise<CustomerCsvText> {
  const bytes = await bytesOf(file, 'Vyber menší soubor.');
  if (WORKBOOK_STARTS.some((start) => start.every((byte, index) => bytes[index] === byte))) {
    throw new Error(`Tohle je sešit Excelu. ${SAVE_AS_UTF8}`);
  }
  const utf8 = utf8Text(bytes);
  if (utf8 !== null) return { text: utf8, guessed: false };
  const text = new TextDecoder('windows-1250').decode(bytes);
  // A zero byte or one windows-1250 has no letter for: the file is in yet another encoding.
  if (text.includes('\u0000') || /[\u0080-\u009f]/.test(text))
    throw new Error(`Soubor nejde správně přečíst. ${SAVE_AS_UTF8}`);
  return { text, guessed: true };
}
