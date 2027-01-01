import { creditBalances } from './creditBalance';
import { customerKey } from './customerKey';
import { diffDays } from './dates';
import { isCreditNote, type Invoice } from './invoice';

export interface CustomerPayments {
  key: string;
  name: string;
  paidCount: number;
  /** Days from issue to payment. */
  averageDays: number;
  lateCount: number;
  /** Days past the due date, over the late invoices only. */
  averageDaysLate: number | null;
}

export interface PaymentStats {
  /** Paid invoices with both an issue date and a payment date; only these are measured. */
  paidCount: number;
  averageDays: number | null;
  lateCount: number;
  /** Invoices something is still owed on. */
  unpaidCount: number;
  /** Paid, but the issue date or the payment date is missing. */
  undatedCount: number;
  customers: CustomerPayments[];
  latePayers: CustomerPayments[];
}

interface Sums {
  name: string;
  count: number;
  days: number;
  lateCount: number;
  daysLate: number;
}

const BY_NAME = new Intl.Collator('cs');

export function paymentStats(invoices: Invoice[]): PaymentStats {
  const byCustomer = new Map<string, Sums>();
  let paidCount = 0;
  let totalDays = 0;
  let lateCount = 0;
  let unpaidCount = 0;
  let undatedCount = 0;
  const balances = creditBalances(invoices);
  for (const { id, paid, paidAt, issueDate, dueDate, customer } of invoices.filter((i) => !isCreditNote(i))) {
    if (!paid) {
      if (balances.get(id)?.owedCents !== 0) unpaidCount += 1;
      continue;
    }
    if (!paidAt || !issueDate) {
      undatedCount += 1;
      continue;
    }
    const days = Math.max(0, diffDays(issueDate, paidAt));
    const key = customerKey(customer);
    const sums = byCustomer.get(key) ?? { name: customer.name, count: 0, days: 0, lateCount: 0, daysLate: 0 };
    paidCount += 1;
    totalDays += days;
    sums.count += 1;
    sums.days += days;
    if (dueDate !== '' && paidAt > dueDate) {
      lateCount += 1;
      sums.lateCount += 1;
      sums.daysLate += diffDays(dueDate, paidAt);
    }
    byCustomer.set(key, sums);
  }
  const customers = [...byCustomer]
    .map(([key, sums]) => ({
      key,
      name: sums.name,
      paidCount: sums.count,
      averageDays: sums.days / sums.count,
      lateCount: sums.lateCount,
      averageDaysLate: sums.lateCount ? sums.daysLate / sums.lateCount : null,
    }))
    .sort((a, b) => BY_NAME.compare(a.name, b.name));
  // The sort is stable, so equal payers keep the name order.
  const latePayers = customers
    .filter((c) => c.lateCount > 0)
    .sort(
      (a, b) =>
        b.lateCount / b.paidCount - a.lateCount / a.paidCount || (b.averageDaysLate ?? 0) - (a.averageDaysLate ?? 0),
    );
  return {
    paidCount,
    averageDays: paidCount ? totalDays / paidCount : null,
    lateCount,
    unpaidCount,
    undatedCount,
    customers,
    latePayers,
  };
}
