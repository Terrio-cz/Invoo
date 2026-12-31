import { FILE_TOO_LARGE, LIMITS } from '../domain/limits';

/**
 * The text of a table file. Only UTF-8 is read: guessing another encoding could store garbled names unnoticed. Throws a
 * Czech message, for a file over the size limit before reading it.
 */
export async function readCsvText(file: Blob): Promise<string> {
  if (file.size > LIMITS.fileBytes) {
    throw new Error(`${FILE_TOO_LARGE} Vyber menší soubor, třeba jen za jeden rok.`);
  }
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error('Soubor se nepodařilo přečíst. Vyber ho prosím znovu.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      'Soubor nejde správně přečíst, nejspíš ho uložil jiný program, třeba Excel. ' +
        'Stáhni si ho znovu a vyber ho rovnou, bez otevírání.',
    );
  }
}
