import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { InvoiceStatus } from '../../domain/invoiceStatus';
import { fixtureCredit, fixtureInvoice } from '../../test/invoiceFixture';
import type { InvoiceBrowserRow } from './InvoiceBrowser';
import { SkyBoard } from './SkyBoard';

const invoice = fixtureInvoice({ dueDate: '2026-09-16' });
const row = (document: typeof invoice, status: InvoiceStatus, total: number, owed = total): InvoiceBrowserRow => ({
  invoice: document,
  status,
  total,
  owed,
  balance: undefined,
  searchText: '',
});
const render = (...rows: InvoiceBrowserRow[]) =>
  renderToStaticMarkup(<SkyBoard rows={rows} today="2026-09-02" onPaid={() => {}} />).replaceAll('\u00a0', ' ');

describe('SkyBoard with credit notes', () => {
  it('says what is still owed, not what the invoice said', () => {
    const html = render(row(invoice, 'pending', 800_000, 740_000));
    expect(html).toContain('7 400 Kč');
    expect(html).not.toContain('8 000 Kč');
  });

  it('asks to give the money back when only a refund waits', () => {
    const paid = { ...invoice, paid: true };
    const html = render(row(paid, 'paid', 800_000), row(fixtureCredit(paid), 'refund', -800_000));
    expect(html).toContain('Nic nečeká</h1>');
    expect(html).toContain('Zákazníkům ještě vrať 8 000 Kč.');
  });

  it('calls nothing paid that a credit note cancelled', () => {
    const html = render(row(invoice, 'credited', 800_000, 0), row(fixtureCredit(invoice), 'credited', -800_000));
    expect(html).not.toContain('zaplacené');
    expect(html).toContain('Nic se nezpozdilo.');
  });
});
