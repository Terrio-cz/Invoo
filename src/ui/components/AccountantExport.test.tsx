import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { AccountantExport } from './AccountantExport';
import { AccountantExportBody } from './AccountantExportBody';

/** What the opened panel holds. */
function render(invoices: Invoice[], today = '2026-09-02'): string {
  return renderToStaticMarkup(
    <AccountantExportBody invoices={invoices} vatPayer={false} today={today} choice={{}} choose={() => {}} />,
  );
}

describe('AccountantExport', () => {
  it('renders nothing without invoices', () => {
    expect(renderToStaticMarkup(<AccountantExport invoices={[]} vatPayer={false} today="2026-09-02" />)).toBe('');
  });

  it('offers December of the previous year in January', () => {
    const html = render([fixtureInvoice()], '2027-01-15');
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
