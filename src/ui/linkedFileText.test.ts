import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import { fixtureInvoice, fixtureLogo, fixtureProfile } from '../test/invoiceFixture';
import type { FileGaps } from '../storage/fileGaps';
import type { LinkState } from '../storage/linkedFileState';
import { linkText, storedWhere, versionDifference } from './linkedFileText';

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
  const asked = (gaps: FileGaps): LinkState => ({
    kind: 'conflict',
    name: 'data.json',
    local: data,
    file: logoOf(1),
    fileText: '',
    gaps,
  });
  const OLDER_WRITER = 'Nejspíš ho uložil jiný počítač dřív, než dostal tvoje poslední změny. Vyber, co platí.';

  it('names at most three invoices the file lacks and counts the rest', () => {
    const gaps = { missing: ['001', '002', '003', '004', '005'], different: [], other: false };
    expect(linkText(asked(gaps), 'ok')).toBe(
      'V souboru data.json chybí faktury, které tady máš (001, 002, 003 a další 2). Smazal jsi je jinde, nebo ' +
        'soubor někdo přepsal? Vyber, co platí.',
    );
  });

  it.each<[string, FileGaps, string]>([
    [
      'one invoice the file holds differently',
      { missing: [], different: ['2026-09-002'], other: false },
      `Faktura 2026-09-002 je v souboru data.json jiná nebo starší než tady. ${OLDER_WRITER}`,
    ],
    [
      'several such invoices',
      { missing: [], different: ['001', '002'], other: false },
      `Faktury 001, 002 jsou v souboru data.json jiné nebo starší než tady. ${OLDER_WRITER}`,
    ],
    [
      'other changes saved here that the file lacks',
      { missing: [], different: [], other: true },
      `V souboru data.json nejsou všechny změny, které jsi tady uložil. ${OLDER_WRITER}`,
    ],
    [
      'all three at once, the file by name only once',
      { missing: ['001'], different: ['002'], other: true },
      'V souboru data.json chybí faktury, které tady máš (001). Faktura 002 je v něm jiná nebo starší než tady. ' +
        `Nejsou v něm ani další změny, které jsi tady uložil. ${OLDER_WRITER}`,
    ],
  ])('says why a changed file was not loaded: %s', (_case, gaps, expected) => {
    expect(linkText(asked(gaps), 'ok')).toBe(expected);
  });
});

describe('storedWhere', () => {
  it.each<[string, LinkState, boolean, string]>([
    ['no file is linked', { kind: 'off' }, true, 'Všechno je uložené jen v tomhle prohlížeči'],
    [
      'the file is saved',
      { kind: 'saved', name: 'data.json', savedAt: null },
      true,
      'Všechno je uložené v tomhle prohlížeči a v souboru data.json',
    ],
    [
      'the data is gone from the browser storage',
      { kind: 'paused', name: 'data.json', gone: true },
      true,
      'V tomhle prohlížeči teď uložené nejsou',
    ],
    [
      'the browser storage does not hold what the page shows',
      { kind: 'paused', name: 'data.json', gone: false },
      true,
      'V tomhle prohlížeči teď uložené nejsou',
    ],
    ['saving is off', { kind: 'saved', name: 'data.json', savedAt: null }, false, 'Teď se nic neukládá'],
  ])('when %s', (_case, link, storing, expected) => {
    expect(storedWhere(link, storing)).toBe(expected);
  });
});
