import { creditBalances } from './creditBalance';
import { customerKey } from './customerKey';
import type { Invoice } from './invoice';
import { getStatus, type InvoiceStatus } from './invoiceStatus';
import { invoiceTotals } from './invoiceTotals';

export interface MonthTotal {
  month: string; // "2026-09"
  cents: number;
  /** `cents` split by the state the invoices are in today. */
  byStatus: Record<InvoiceStatus, number>;
}

export interface CustomerTotal {
  key: string;
  name: string;
  cents: number;
  count: number;
}

export interface InvoiceStats {
  yearCents: number;
  yearCount: number;
  unpaidCents: number;
  unpaidCount: number;
  overdueCount: number;
  months: MonthTotal[];
  customers: CustomerTotal[];
}

function lastMonths(today: string, count: number): string[] {
  const [y = 0, m = 1] = today.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(y, m - 1 - (count - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

/**
 * Totals by issue date, each document with its own supplier's VAT status; the year is the calendar year of today. A
 * credit note adds its negative total to its own month; counts are of invoices, and unpaid is what is still owed.
 */
export function invoiceStats(invoices: Invoice[], today: string): InvoiceStats {
  const year = today.slice(0, 4);
  const months = lastMonths(today, 12).map((month) => ({
    month,
    cents: 0,
    byStatus: { paid: 0, pending: 0, overdue: 0, credited: 0, refund: 0 },
  }));
  const balances = creditBalances(invoices);
  const byCustomer = new Map<string, CustomerTotal>();
  const stats: InvoiceStats = {
    yearCents: 0,
    yearCount: 0,
    unpaidCents: 0,
    unpaidCount: 0,
    overdueCount: 0,
    months,
    customers: [],
  };
  for (const invoice of invoices) {
    const cents = invoiceTotals(invoice).totalCents;
    const count = invoice.creditOf ? 0 : 1;
    const balance = balances.get(invoice.id);
    const status = getStatus(invoice, today, balance);
    if (invoice.issueDate.startsWith(year)) {
      stats.yearCents += cents;
      stats.yearCount += count;
    }
    if (status === 'pending' || status === 'overdue') {
      stats.unpaidCents += balance?.owedCents ?? cents;
      stats.unpaidCount += 1;
      if (status === 'overdue') stats.overdueCount += 1;
    }
    const month = months.find((m) => m.month === invoice.issueDate.slice(0, 7));
    if (month) {
      month.cents += cents;
      month.byStatus[status] += cents;
    }
    const key = customerKey(invoice.customer);
    const entry = byCustomer.get(key) ?? { key, name: invoice.customer.name, cents: 0, count: 0 };
    entry.cents += cents;
    entry.count += count;
    byCustomer.set(key, entry);
  }
  stats.customers = [...byCustomer.values()].sort((a, b) => b.cents - a.cents);
  return stats;
}
