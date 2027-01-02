import { setPrintTitle } from './printTitle';

/**
 * Opens the browser print dialog for the document on screen. Browsers name the PDF after the page title, so the
 * title is "Faktura <číslo>", or "Dobropis <číslo>", until printing ends.
 */
export function printInvoice(number: string, kind: 'Faktura' | 'Dobropis' = 'Faktura'): void {
  setPrintTitle(`${kind} ${number}`);
  window.print();
}
