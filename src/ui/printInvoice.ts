import { setPrintTitle } from './printTitle';

/**
 * Opens the browser print dialog for the invoice on screen. Browsers name the PDF after the page title, so the
 * title is "Faktura <číslo>" until printing ends.
 */
export function printInvoice(invoiceNumber: string): void {
  setPrintTitle(`Faktura ${invoiceNumber}`);
  window.print();
}
