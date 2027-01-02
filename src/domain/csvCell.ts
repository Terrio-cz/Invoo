import { cleanText } from './importedText';

/** Whether a cell holds anything; far cheaper than `cellText` for a sheet of millions of blank cells. */
export function isFilled(cell: string): boolean {
  return cell !== '' && cell.trim() !== '';
}

/** The clean text of a cell. `="00001121"`, written so that a spreadsheet keeps the zeros, is the text inside. */
export function cellText(cell: string): string {
  return cleanText(cell.trim().replace(/^="([^"]*)"$/, '$1'));
}
