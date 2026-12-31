import type { Invoice } from './invoice';
import { isdocPayment } from './isdocPayment';
import { asksToCheckZero } from './uncheckedZero';

export interface IsdocRemark {
  message: string;
  /** Whether saving the invoice in the editor settles it. */
  fixInInvoice: boolean;
}

/** What the user should know about a file that was made. */
export function isdocRemarks(invoice: Invoice): IsdocRemark[] {
  const remarks: IsdocRemark[] = [];
  // The file states the rate as a fact, and an accounting program takes it over without asking.
  if (asksToCheckZero(invoice)) {
    const message =
      'Sazbu 0 % u některé položky ještě nikdo nepotvrdil. Ověř ji ve faktuře, fakturu ulož a stáhni ISDOC znovu.';
    remarks.push({ message, fixInInvoice: true });
  }
  const { remark } = isdocPayment(invoice);
  if (remark) remarks.push({ message: remark, fixInInvoice: false });
  return remarks;
}
