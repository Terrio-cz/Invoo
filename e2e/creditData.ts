import { emptyAppData } from '../src/storage/appData';
import type { Invoice } from '../src/domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';

// The browser clock stands at 2. 9. 2026.
const supplier = { ...fixtureInvoice().supplier, vatPayer: true };
const items = [fixtureItem('Vývoj webu', '1', 1_000_000, 21)];
const part = [fixtureItem('Sleva', '1', 50_000, 21)];

function invoice(sequence: string, customer: string, overrides: Partial<Invoice> = {}): Invoice {
  const number = `2026-09-${sequence}`;
  return fixtureInvoice({
    id: number,
    number,
    supplier,
    items,
    customer: { ...fixtureInvoice().customer, name: customer },
    ...overrides,
  });
}

function credit(original: Invoice, sequence: string, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureCredit(original, {
    id: `d2026-${sequence}`,
    number: `D2026-${sequence}`,
    issueDate: '2026-09-02',
    taxableSupplyDate: '2026-09-02',
    ...overrides,
  });
}

/**
 * Of 12 100 Kč each: one partly credited (11 495 Kč owed), one credited whole, one paid with 605 Kč to give back and,
 * with `late`, one past due.
 */
export function creditedDocuments({ late = true }: { late?: boolean } = {}): Invoice[] {
  const partly = invoice('001', 'Alfa Test a.s.');
  const cancelled = invoice('002', 'Beta Test a.s.');
  const paid = invoice('003', 'Gama Test a.s.', { paid: true, paidAt: '2026-09-01' });
  const overdue = invoice('004', 'Delta Test a.s.', { issueDate: '2026-08-16', dueDate: '2026-08-30' });
  return [
    partly,
    cancelled,
    paid,
    ...(late ? [overdue] : []),
    credit(partly, '001', { items: part }),
    credit(cancelled, '002'),
    credit(paid, '003', { items: part }),
  ];
}

export function backupOf(invoices: Invoice[], vatPayer = true) {
  const data = { ...emptyAppData(), supplier: { ...fixtureProfile(), vatPayer }, invoices };
  return { name: 'zaloha.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}
