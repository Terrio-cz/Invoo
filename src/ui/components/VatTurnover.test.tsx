import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../../test/invoiceFixture';
import { VatTurnover } from './VatTurnover';

function invoice(issueDate: string, cents: number): Invoice {
  return fixtureInvoice({ issueDate, items: [fixtureItem('Práce', '1', cents)] });
}

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(invoices: Invoice[], profile: SupplierProfile = fixtureProfile()): string {
  return renderToStaticMarkup(<VatTurnover invoices={invoices} profile={profile} today="2026-12-30" />).replaceAll(
    '\u00a0',
    ' ',
  );
}

describe('VatTurnover', () => {
  it('shows nothing to a VAT payer', () => {
    expect(render([invoice('2026-09-02', 200_000_040)], fixtureProfile({ vatPayer: true }))).toBe('');
  });

  it('shows an excess of a few haléře to the haléř', () => {
    const html = render([invoice('2026-09-02', 200_000_040)]);
    expect(html).toContain('<strong>2 000 000,40 Kč</strong>');
    expect(html).toContain('překročil limit');
  });

  it("replaces the current year's status with the notice about last year", () => {
    const html = render([invoice('2025-09-02', 200_000_001), invoice('2026-09-02', 100)]);
    expect(html).toContain('obrat za rok 2025 (2 000 000,01 Kč) překročil limit');
    expect(html).not.toContain('Do limitu zbývá');
  });
});
