import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { PaymentStats } from './PaymentStats';

function paid(name: string, paidAt: string | null): Invoice {
  return fixtureInvoice({
    issueDate: '2026-09-01',
    dueDate: '2026-09-12',
    paid: true,
    paidAt,
    customer: { name, street: '', city: '', zip: '', ico: '', dic: '' },
  });
}

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(invoices: Invoice[]): string {
  return renderToStaticMarkup(<PaymentStats invoices={invoices} />).replaceAll('\u00a0', ' ');
}

describe('PaymentStats', () => {
  it('shows the figures in a captioned table with column and row headers', () => {
    const html = render([paid('Acme', '2026-09-11'), paid('Acme', '2026-09-16')]);
    expect(html).toContain('<caption id="payment-stats-caption">Platby podle odběratelů</caption>');
    expect(html).toContain('<th scope="col" role="columnheader">Odběratel</th>');
    expect(html).toContain('<th scope="row" role="rowheader">Acme</th>');
    expect(html).toContain('<td role="cell" class="num">12,5 dne</td>');
    expect(html).toContain('50 % (1 z 2)');
  });

  it('shows a sentence and no table when no invoice can be measured', () => {
    const html = render([paid('Acme', null)]);
    expect(html).toContain('Zatím tu není');
    expect(html).not.toContain('<table');
    expect(html).not.toMatch(/NaN|null/);
  });

  it('splits the left-out invoices into unpaid and paid without a date', () => {
    const html = render([paid('Acme', null), fixtureInvoice(), fixtureInvoice({ id: 'b' })]);
    expect(html).toContain('Mimo výpočet: 2 nezaplacené faktury, 1 zaplacená faktura bez data úhrady nebo vystavení.');
  });

  it('claims only the measured payments were on time while an unpaid invoice is overdue', () => {
    const html = render([paid('Acme', '2026-09-11'), fixtureInvoice({ dueDate: '2026-09-16' })]);
    expect(html).toContain('Všechny započítané platby přišly včas.');
    expect(html).not.toContain('Kdo platí pozdě');
  });

  it('says how many late payers beyond the first five are only in the table', () => {
    const html = render(['A', 'B', 'C', 'D', 'E', 'F'].map((name) => paid(name, '2026-09-16')));
    expect(html.match(/po splatnosti, zpoždění/g)).toHaveLength(5);
    expect(html).toContain('A ještě 1 odběratel v tabulce níže.');
  });
});
