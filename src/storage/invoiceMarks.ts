import type { Invoice } from '../domain/invoice';
import type { InvoiceMark } from '../domain/invoiceMark';

const HAS: [InvoiceMark, (invoice: Invoice) => boolean][] = [
  ['paid', ({ paid }) => paid],
  ['sent', ({ sentAt }) => sentAt !== null],
  ['reminded', ({ remindedAt }) => remindedAt !== null],
];

/** The invoice as it was written: without its marks and the time it was saved. */
export function withoutMarks(invoice: Invoice): Invoice {
  return { ...invoice, savedAt: '', paid: false, paidAt: null, sentAt: null, remindedAt: null };
}

/**
 * The marks the invoice has `there` and lacks `here`. A reminder of an invoice that is paid on either side is left
 * out: it says nothing any more, and the app does not offer to set it on a paid invoice.
 */
export function missingMarks(here: Invoice, there: Invoice): InvoiceMark[] {
  const settled = here.paid || there.paid;
  return HAS.filter(([mark, has]) => has(there) && !has(here) && !(mark === 'reminded' && settled)).map(
    ([mark]) => mark,
  );
}
