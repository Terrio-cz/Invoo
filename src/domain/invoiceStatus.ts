import type { CreditBalance } from './creditBalance';
import { diffDays } from './dates';
import type { Invoice } from './invoice';

export type InvoiceStatus = 'paid' | 'pending' | 'overdue' | 'credited' | 'refund';

/** `balance` is that of the invoice by `creditBalances`; a credit note has none. */
export function getStatus(invoice: Invoice, today: string, balance: CreditBalance | undefined): InvoiceStatus {
  if (invoice.paid) return 'paid';
  if (invoice.creditOf) return invoice.creditOf.refund ? 'refund' : 'credited';
  if (balance?.owedCents === 0) return 'credited';
  return invoice.dueDate !== '' && invoice.dueDate < today ? 'overdue' : 'pending';
}

/** Days until the due date; negative once it has passed. */
export function daysToDue(invoice: Invoice, today: string): number {
  return diffDays(today, invoice.dueDate);
}
