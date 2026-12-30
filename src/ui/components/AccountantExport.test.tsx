import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { AccountantExport } from './AccountantExport';

function render(invoices: Invoice[]): string {
  return renderToStaticMarkup(<AccountantExport invoices={invoices} vatPayer={false} today="2026-09-02" />);
}

describe('AccountantExport', () => {
  it('renders nothing without invoices', () => {
    expect(render([])).toBe('');
  });

  it('offers December of the previous year in January', () => {
    const html = renderToStaticMarkup(
      <AccountantExport invoices={[fixtureInvoice()]} vatPayer={false} today="2027-01-15" />,
    );
    expect(html).toContain('<option value="12" selected="">Prosinec</option>');
    expect(html).toContain('<option value="2026" selected="">2026</option>');
  });

  it('writes a year below 1000 with four digits', () => {
    expect(render([fixtureInvoice({ issueDate: '0202-09-02' })])).toContain('>0202</option>');
  });

  it('names the invoices left out for a missing date', () => {
    const html = render([
      fixtureInvoice({ number: '2025-01-002', issueDate: '' }),
      fixtureInvoice({ number: '2025-01-001', issueDate: '' }),
    ]);
    expect(html).toContain('Bez data vystavení, a tedy mimo export: 2 faktury (2025-01-001, 2025-01-002).');
  });
});
