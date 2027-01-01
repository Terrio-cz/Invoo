import type { Invoice } from '../domain/invoice';

/** What the user marks on an invoice after it is written. */
export type InvoiceMark = 'paid' | 'sent' | 'reminded';

const HAS: [InvoiceMark, (invoice: Invoice) => boolean][] = [
  ['paid', ({ paid }) => paid],
  ['sent', ({ sentAt }) => sentAt !== null],
  ['reminded', ({ remindedAt }) => remindedAt !== null],
];

/** The invoice as it was written: without its marks and the time it was saved. */
export function withoutMarks(invoice: Invoice): Invoice {
  return { ...invoice, savedAt: '', paid: false, paidAt: null, sentAt: null, remindedAt: null };
}

/** The marks the invoice has `there` and lacks `here`. */
export function missingMarks(here: Invoice, there: Invoice): InvoiceMark[] {
  return HAS.filter(([, has]) => has(there) && !has(here)).map(([mark]) => mark);
}
