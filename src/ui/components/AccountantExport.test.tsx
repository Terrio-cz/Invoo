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

  it('names the invoices left out for a missing date', () => {
    const html = render([
      fixtureInvoice({ number: '2025-01-002', issueDate: '' }),
      fixtureInvoice({ number: '2025-01-001', issueDate: '' }),
    ]);
    expect(html).toContain('Bez data vystavení, a tedy mimo export: 2 faktury (2025-01-001, 2025-01-002).');
  });
});
