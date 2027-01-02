import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { incomeSummary } from '../../domain/incomeSummary';
import type { Invoice } from '../../domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureProfile } from '../../test/invoiceFixture';
import { IncomeReport } from './IncomeReport';

function paid(cents: number, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ paid: true, paidAt: '2026-03-01', items: [fixtureItem('Práce', '1', cents)], ...overrides });
}

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(invoices: Invoice[], year = 2026): string {
  return renderToStaticMarkup(
    <IncomeReport
      summary={incomeSummary(invoices, '00001121', year)}
      rate={60}
      profile={fixtureProfile()}
      profileSaved
      today="2026-12-31"
    />,
  ).replaceAll('\u00a0', ' ');
}

const ALL_SUPPLIERS = 'V Nastavení nemáš vyplněné IČO, proto se počítají faktury všech dodavatelů.';

describe('IncomeReport', () => {
  it.each(['', '   '])('says above the figures that every supplier counts when the own IČO is "%s"', (ico) => {
    const html = renderToStaticMarkup(
      <IncomeReport
        summary={incomeSummary([], ico, 2026)}
        rate={60}
        profile={null}
        profileSaved={false}
        today="2026-12-31"
      />,
    );
    expect(html.split('<dl')[0]).toContain(ALL_SUPPLIERS);
  });

  const UNSAVED = 'V Nastavení nemáš uložené údaje, za tvoje proto bereme IČO dodavatele z nejnovější faktury.';

  function renderFor(ico: string, profileSaved: boolean): string {
    const profile = fixtureProfile({ party: { ...fixtureProfile().party, ico } });
    return renderToStaticMarkup(
      <IncomeReport
        summary={incomeSummary([], ico, 2026)}
        rate={60}
        profile={profile}
        profileSaved={profileSaved}
        today="2026-12-31"
      />,
    );
  }

  it('prints no empty IČO for an IČO of spaces only', () => {
    expect(renderFor('   ', true)).not.toContain('IČO    ');
    expect(renderFor('   ', true)).toContain('Ukázka s.r.o. · Stav k');
  });

  it('says that the IČO comes from the newest invoice when no details are saved', () => {
    expect(renderFor('00001121', false)).toContain(UNSAVED);
  });

  it.each([
    ['the details are saved', '00001121', true],
    ['there is no IČO to take', '', false],
  ])('says nothing about the newest invoice when %s', (_, ico, saved) => {
    expect(renderFor(ico, saved)).not.toContain(UNSAVED);
  });

  it('gives no such warning when the own IČO is known', () => {
    expect(render([])).not.toContain(ALL_SUPPLIERS);
  });

  it('says the caps are unknown and shows no tax base for such a year', () => {
    const html = render([paid(100_000, { paidAt: '2022-03-01' })], 2022);
    expect(html).toContain('Stropy paušálu pro rok 2022 Invoo nemá ověřené');
    expect(html).not.toContain('Odhad základu daně (');
  });

  it('names the cap and the year when the expenses reach it', () => {
    expect(render([paid(300_000_000)])).toContain('Výdaje jsou na stropu 1 200 000,00 Kč pro rok 2026.');
  });

  it('shows the total of the invoices without a payment date', () => {
    expect(render([paid(123_400, { paidAt: null })])).toContain('Celkem bez data úhrady: 1 234,00 Kč.');
  });

  it("shows the total of another supplier's invoices", () => {
    const { supplier } = fixtureInvoice();
    const other = { ...supplier, party: { ...supplier.party, ico: '90000005' } };
    expect(render([paid(123_400, { supplier: other })])).toContain('Celkem s jiným IČO dodavatele: 1 234,00 Kč.');
  });

  it('explains a zero lump sum when refunds outweigh the income', () => {
    const html = render([paid(-600_000)]);
    expect(html).toContain('Vrácené platby převýšily příjmy');
    expect(html).toContain('<dd>0,00 Kč</dd>');
  });

  const undated = paid(100_000, { paidAt: null });

  it.each<[string, Invoice, string]>([
    ['an invoice', undated, 'Datum doplníš v detailu faktury.</p>'],
    [
      'a refund',
      fixtureCredit(undated, { paid: true }, { refund: true }),
      'Datum doplníš v detailu faktury, u vrácených peněz v detailu dobropisu.</p>',
    ],
  ])('says where to date %s paid without a date', (_, invoice, advice) => {
    expect(render([invoice])).toContain(advice);
  });
});
