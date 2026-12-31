import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { vatSummary } from '../../domain/vatSummary';
import { fixtureInvoice, fixtureItem, fixtureProfile, fixtureReverseCharge } from '../../test/invoiceFixture';
import { VatReport } from './VatReport';

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(invoices: Invoice[], ico = '00001121', profileSaved = true): string {
  return renderToStaticMarkup(
    <VatReport
      summary={vatSummary(invoices, ico, { kind: 'month', year: 2026, month: 9 })}
      profile={fixtureProfile({ vatPayer: true })}
      profileSaved={profileSaved}
      today="2026-10-01"
    />,
  ).replaceAll('\u00a0', ' ');
}

describe('VatReport', () => {
  it('gives the reverse charge a row without VAT, apart from the 0 % row', () => {
    const rows = render([fixtureReverseCharge()])
      .split('</tr>')
      .map((row) => row.replace(/<[^>]*>/g, '|').replace(/\|+/g, '|'));
    expect(rows).toContainEqual(expect.stringContaining('|Sazba 0 %|90,00 Kč|0,00 Kč|'));
    expect(rows).toContainEqual(
      expect.stringContaining('|Přenesená daňová povinnost (daň přizná odběratel)|1 620,00 Kč|–|'),
    );
  });

  it('warns that every supplier counts without an own IČO', () => {
    expect(render([], '')).toContain('V Nastavení nemáš vyplněné IČO');
  });

  it('warns that the details are not saved', () => {
    expect(render([], '00001121', false)).toContain('V Nastavení nemáš uložené údaje');
  });

  it('lists the invoices left out with their totals and states the number of non-payer ones', () => {
    const { supplier } = fixtureReverseCharge();
    const other = { ...supplier, party: { ...supplier.party, ico: '90000005' } };
    const html = render([
      fixtureReverseCharge({ id: 'undated', taxableSupplyDate: '' }),
      fixtureReverseCharge({ id: 'other', supplier: other }),
      fixtureInvoice(),
    ]);
    expect(html).toContain('Faktury bez DUZP (nezapočteno)');
    expect(html).toContain('Celkem bez DUZP: základ 8 055,00 Kč, DPH 1 312,20 Kč.');
    expect(html).toContain('Faktury s jiným IČO dodavatele (nezapočteno)');
    expect(html).toContain('Celkem s jiným IČO dodavatele: základ 8 055,00 Kč, DPH 1 312,20 Kč.');
    expect(html).toContain('v tomhle období podle data vystavení: 1 faktura.');
  });

  describe('with the rounding of an imported invoice', () => {
    // 1 000,00 at 21 % with 210,00 of VAT and a rounding of 0,48 down or up.
    const imported = (id: string, roundingCents: number, overrides: Partial<Invoice> = {}) =>
      fixtureReverseCharge({
        id,
        discount: undefined,
        items: [
          fixtureItem('Vývoj webu', '1', 100_000, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', roundingCents, 0, 'zaokrouhleni'),
        ],
        ...overrides,
      });

    it('shows the base without it and says where it went', () => {
      const html = render([imported('a', -48), imported('undated', -48, { taxableSupplyDate: '' })]);
      expect(html).toContain('<p>Zaokrouhlení z Fakturoidu (-0,48 Kč) není plnění, do základu ho nepočítáme.</p>');
      expect(html).not.toContain('Sazba 0 %');
      expect(html).not.toContain('999,52');
      expect(html.match(/>1 000,00 Kč</g)).toHaveLength(4);
      expect(html).toContain('Celkem bez DUZP: základ 1 000,00 Kč, DPH 210,00 Kč.');
    });

    it('says nothing when the roundings cancel out', () => {
      const html = render([imported('a', -48), imported('b', 48)]);
      expect(html).not.toContain('Zaokrouhlení');
      expect(html).not.toContain('Sazba 0 %');
    });
  });

  it('says that nothing is counted for an empty period', () => {
    expect(render([])).toContain('Za září 2026 se nepočítá žádná faktura.');
  });

  it('does not deny the invoices with VAT that it lists as left out', () => {
    const html = render([fixtureReverseCharge({ id: 'undated', taxableSupplyDate: '' })]);
    expect(html).toContain('Za září 2026 se nepočítá žádná faktura.');
    expect(html).toContain('Faktury bez DUZP (nezapočteno)');
    expect(html).not.toContain('není žádná faktura s DPH');
    expect(html).not.toContain('Součty podle sazeb');
  });
});
