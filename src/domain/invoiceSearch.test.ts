import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { invoiceSearchText, matchesSearch } from './invoiceSearch';

const invoice = fixtureInvoice({
  number: '2026-09-001',
  customer: { name: 'Český Vzorek s.r.o.', street: '', city: '', zip: '', ico: '00001121', dic: '' },
  items: [fixtureItem('Grafický návrh (leták)', '1', 500_000), fixtureItem('Tisk', '1', 750_000)],
});
const finds = (query: string, totalCents = 1_250_000) => matchesSearch(invoiceSearchText(invoice, totalCents), query);

describe('matchesSearch', () => {
  it.each([
    ['number', '2026-09-001'],
    ['customer name', 'vzorek'],
    ['IČO', '00001121'],
    ['first item', 'leták'],
    ['later item', 'tisk'],
    ['amount', '12500'],
  ])('finds an invoice by its %s', (_field, query) => {
    expect(finds(query)).toBe(true);
  });

  it.each(['cesky', 'ČESKÝ', 'graficky', 'letak'.normalize('NFD'), 'leták'.normalize('NFD')])(
    'ignores diacritics and case in "%s"',
    (query) => {
      expect(finds(query)).toBe(true);
    },
  );

  it('finds decomposed text in the invoice by a plain query', () => {
    const decomposed = fixtureInvoice({ items: [fixtureItem('Údržba'.normalize('NFD'), '1', 100)] });
    expect(matchesSearch(invoiceSearchText(decomposed, 100), 'udrzba')).toBe(true);
  });

  it('takes the words in any order across fields', () => {
    expect(finds('tisk vzorek 09-001')).toBe(true);
  });

  it('requires every word', () => {
    expect(finds('vzorek fotografie')).toBe(false);
  });

  it.each(['12 500', '12\u00a0500,00\u00a0Kč', '12 500,00 Kč', '12500', '12500,00', '12500.00'])(
    'finds the amount written as "%s"',
    (query) => {
      expect(finds(query)).toBe(true);
    },
  );

  it.each(['12500,5', '12500.50'])('finds an amount with haléře typed as "%s"', (query) => {
    expect(finds(query, 1_250_050)).toBe(true);
  });

  it('does not read a grouped amount as two loose numbers', () => {
    const december = fixtureInvoice({ number: '2026-12-001' });
    expect(matchesSearch(invoiceSearchText(december, 500_000), '12 500')).toBe(false);
  });

  it('keeps a month and a sequence apart, so "09 001" finds 2026-09-001', () => {
    expect(finds('09 001')).toBe(true);
  });

  it('does not join digits of two fields into one number', () => {
    const two = fixtureInvoice({ items: [fixtureItem('Série 7', '1', 100), fixtureItem('100 kusů', '1', 100)] });
    expect(matchesSearch(invoiceSearchText(two, 200), '7100')).toBe(false);
  });

  it.each(['10 001', '2026 10 001', '2026-10-001'])('finds an October number typed as "%s"', (query) => {
    const october = fixtureInvoice({ number: '2026-10-001' });
    expect(matchesSearch(invoiceSearchText(october, 100), query)).toBe(true);
  });

  it.each(['12 500,-', '12500,-', '12500,–', '12500,--', '12500Kč', '12 500,- Kč'])(
    'finds the amount written as a price "%s"',
    (query) => {
      expect(finds(query)).toBe(true);
    },
  );

  it('finds an item text "Sleva 500,-" by "500,-"', () => {
    const discount = fixtureInvoice({ items: [fixtureItem('Sleva 500,-', '1', 100)] });
    expect(matchesSearch(invoiceSearchText(discount, 100), '500,-')).toBe(true);
  });

  it.each(['2026-09-001', '09 001', 'D2027-001', 'dobropis'])('finds a credit note by "%s"', (query) => {
    expect(matchesSearch(invoiceSearchText(fixtureCredit(fixtureInvoice()), -800_000), query)).toBe(true);
  });

  it('does not find an invoice by "dobropis"', () => {
    expect(finds('dobropis')).toBe(false);
  });

  it.each(['', '   '])('matches everything for the blank query "%s"', (query) => {
    expect(finds(query)).toBe(true);
  });

  it.each([
    ['(leták)', true],
    ['.*', false],
  ])('reads "%s" as plain text', (query, expected) => {
    expect(finds(query)).toBe(expected);
  });
});
