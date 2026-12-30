import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import { fixtureInvoice, fixtureLogo, fixtureProfile } from '../test/invoiceFixture';
import { linkText, versionDifference } from './linkedFileText';

const invoices = (...numbers: string[]) => numbers.map((number) => fixtureInvoice({ id: number, number }));
const data: AppData = {
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: invoices('001', '002', '003', '004', '005'),
  items: [{ description: 'Vývoj', unit: 'h', unitPriceCents: 100, vatRate: 0 }],
};
const logoOf = (n: number): AppData => ({
  ...data,
  supplier: fixtureProfile({ appearance: { ...fixtureProfile().appearance, logoId: 'logo-1' } }),
  logos: [{ id: 'logo-1', dataUrl: fixtureLogo(n) }],
});

describe('versionDifference', () => {
  it.each<[string, AppData, AppData, string]>([
    [
      'an invoice marked as sent',
      data,
      { ...data, invoices: data.invoices.map((i) => (i.id === '002' ? { ...i, sentAt: '2026-09-03' } : i)) },
      'změněné faktury 002',
    ],
    [
      'more than three changed invoices',
      data,
      { ...data, invoices: data.invoices.map((i) => ({ ...i, note: 'Jiná' })) },
      'změněné faktury 001, 002, 003 a další 2',
    ],
    ['the supplier', data, { ...data, supplier: fixtureProfile({ email: 'a@example.cz' }) }, 'údaje dodavatele'],
    [
      'the price of a saved item',
      data,
      { ...data, items: [{ ...data.items[0]!, unitPriceCents: 200 }] },
      'uložené položky',
    ],
    ['the image of a logo', logoOf(1), logoOf(2), 'loga'],
    ['the order alone', data, { ...data, invoices: [...data.invoices].reverse() }, 'pořadí faktur'],
    [
      'other invoices',
      { ...data, invoices: invoices('001', '002') },
      { ...data, invoices: invoices('001', '009') },
      'faktury jen v prohlížeči 002; faktury jen v souboru 009',
    ],
  ])('names %s', (_case, local, file, expected) => {
    expect(versionDifference(local, file)).toBe(expected);
  });
});

describe('linkText', () => {
  it('names at most three invoices the file lacks and counts the rest', () => {
    const missing = ['001', '002', '003', '004', '005'];
    const link = { kind: 'conflict', name: 'data.json', local: data, file: logoOf(1), fileText: '', missing } as const;
    expect(linkText({ ...link, missing }, 'ok')).toBe(
      'V souboru data.json chybí faktury, které tady máš (001, 002, 003 a další 2). Smazal jsi je jinde, nebo ' +
        'soubor někdo přepsal? Vyber, co platí.',
    );
  });
});
