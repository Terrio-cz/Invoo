import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { incomeSummary } from '../../domain/incomeSummary';
import type { Invoice } from '../../domain/invoice';
import type { LumpSumRate } from '../../domain/lumpSum';
import { fixtureCredit, fixtureDiscounted, fixtureInvoice, fixtureItem } from '../../test/invoiceFixture';
import { TaxReturnDownload } from './TaxReturnDownload';

const OWN = '00001121';

function paid(cents: number, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ paid: true, paidAt: '2025-03-01', items: [fixtureItem('Práce', '1', cents)], ...overrides });
}

const { supplier } = fixtureInvoice();
const otherSupplier = { ...supplier, party: { ...supplier.party, ico: '90000005' } };

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(
  invoices: Invoice[],
  {
    ico = OWN,
    profileSaved = true,
    year = 2025,
    rate = 60,
  }: { ico?: string; profileSaved?: boolean; year?: number; rate?: LumpSumRate } = {},
): string {
  return renderToStaticMarkup(
    <TaxReturnDownload summary={incomeSummary(invoices, ico, year)} rate={rate} profileSaved={profileSaved} />,
  ).replaceAll('\u00a0', ' ');
}

describe('TaxReturnDownload', () => {
  it('shows only the reason for a year without a file', () => {
    const html = render([paid(100_000, { paidAt: '2026-03-01' })], { year: 2026 });
    expect(html).toContain('Finanční správa zatím nezveřejnila podobu souboru pro rok 2026');
    expect(html).not.toMatch(/<(button|select|dl|ol|details)/);
  });

  it('shows the whole-crown amounts of the file', () => {
    // 12 345,00 at 60 %: 12 345, 7 407 and 4 938, the lines of src/test/epo/priznani-2025.xml.
    const amounts = [...render([paid(1_234_500)]).matchAll(/<dd>([^<]*)<\/dd>/g)].map((match) => match[1]);
    expect(amounts).toEqual(['12 345 Kč', '7 407 Kč', '4 938 Kč']);
  });

  it('names the chosen rate beside the expenses', () => {
    expect(render([paid(1_234_500)], { rate: 40 })).toContain('<dt>Výdaje paušálem 40 %</dt><dd>4 938 Kč</dd>');
  });

  it.each([2024, 2025])('names the years the advice is about in the return of %i', (year) => {
    const html = render([paid(100_000, { paidAt: `${year}-03-01` })], { year });
    expect(html).toContain(`Přiznání za rok ${year} už máš podané?`);
    expect(html).toContain(`Byly v přiznání za rok ${year - 1} skutečné výdaje?`);
  });

  const returned = (paidOn: string | null, refund: boolean, overrides: Partial<Invoice> = {}) =>
    fixtureCredit(
      paid(100_000),
      { items: [fixtureItem('Vrácení', '1', 50_000)], paid: true, paidAt: paidOn, ...overrides },
      { refund },
    );

  it.each<[string, Invoice[], string]>([
    [
      'a refund without its date',
      [returned(null, true)],
      'Dobropisy bez data úhrady nejsou v souboru (1 dobropis, -500,00 Kč). Datum doplníš v detailu faktury, u vrácených peněz v detailu dobropisu.',
    ],
    [
      'an undated invoice with a lowering credit note',
      [paid(70_000, { id: 'u', paidAt: null }), returned(null, false)],
      'Faktury a dobropisy bez data úhrady nejsou v souboru (1 faktura a 1 dobropis, 200,00 Kč). Datum doplníš v detailu faktury.</li>',
    ],
    [
      'a credit note of another IČO',
      [returned('2025-04-01', true, { supplier: otherSupplier })],
      'Dobropisy s jiným IČO dodavatele nejsou v souboru (1 dobropis, -500,00 Kč).',
    ],
  ])('names %s among what is left out', (_, leftOut, notice) => {
    expect(render([paid(100_000), ...leftOut])).toContain(notice);
  });

  const NOTICES = {
    undated: 'Faktury bez data úhrady nejsou v souboru (1 faktura, 500,00 Kč).',
    otherSupplier: 'Faktury s jiným IČO dodavatele nejsou v souboru (1 faktura, 700,00 Kč).',
    allSuppliers: 'V Nastavení nemáš vyplněné IČO',
    unsaved: 'V Nastavení nemáš uložené údaje',
    vat: 'U faktur s DPH je v souboru částka bez DPH.',
  };

  const own = paid(100_000);

  it.each<[keyof typeof NOTICES | null, Invoice[], { ico?: string; profileSaved?: boolean }]>([
    [null, [own], {}],
    ['undated', [own, paid(50_000, { id: 'u', paidAt: null })], {}],
    ['otherSupplier', [own, paid(70_000, { id: 'o', supplier: otherSupplier })], {}],
    ['allSuppliers', [own], { ico: '', profileSaved: false }],
    ['unsaved', [own], { profileSaved: false }],
    ['vat', [own, fixtureDiscounted({ id: 'v', paid: true, paidAt: '2025-04-01' })], {}],
  ])('warns about %s and about nothing else', (expected, invoices, options) => {
    const html = render(invoices, options);
    const shown = Object.entries(NOTICES)
      .filter(([, text]) => html.includes(text))
      .map(([name]) => name);
    expect(shown).toEqual(expected === null ? [] : [expected]);
    expect(html.includes('Než soubor stáhneš')).toBe(expected !== null);
  });
});
