import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import { fixtureInvoice, fixtureLogo, fixtureProfile } from '../test/invoiceFixture';
import type { LinkState } from '../storage/linkedFileState';
import { afterClearing, linkText, storedWhere, versionDifference } from './linkedFileText';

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
      'změněná faktura 002',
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
      'faktura jen v prohlížeči 002; faktura jen v souboru 009',
    ],
    [
      'several invoices only one side has',
      { ...data, invoices: invoices('001', '002', '003') },
      { ...data, invoices: invoices('001', '008', '009') },
      'faktury jen v prohlížeči 002, 003; faktury jen v souboru 008, 009',
    ],
  ])('names %s', (_case, local, file, expected) => {
    expect(versionDifference(local, file)).toBe(expected);
  });
});

describe('linkText', () => {
  const asked = (foreign: boolean): LinkState => ({
    kind: 'conflict',
    name: 'data.json',
    local: data,
    file: logoOf(1),
    fileText: '',
    foreign,
  });

  it('says of a file that alone changed why it was not loaded', () => {
    expect(linkText(asked(true), 'ok')).toBe(
      'Soubor data.json nenavazuje na data, která máš tady. Přepsal ho jiný počítač, který ještě neměl tvoje ' +
        'poslední změny, nebo ho něco nahradilo jinou verzí. Vyber, co platí.',
    );
  });

  it('says so when both sides changed', () => {
    expect(linkText(asked(false), 'ok')).toBe(
      'Soubor data.json se změnil jinde a tady máš taky změny. Vyber, co platí. Druhou verzi ti předtím stáhnu.',
    );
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

describe('where the data is stored with Google Drive connected', () => {
  const saved: LinkState = { kind: 'saved', name: 'Invoo – data faktur.json', savedAt: null };
  const offline: LinkState = { kind: 'problem', name: 'Invoo – data faktur.json', problem: 'offline', text: null };

  it('names Google Drive, not a file', () => {
    expect(storedWhere(saved, true, 'drive')).toBe('Všechno je uložené v tomhle prohlížeči a na tvém Google Disku');
    expect(afterClearing(saved, true, 'drive')).toBe('Když smažeš data prohlížeče, zůstanou na Google Disku.');
  });

  it('does not promise what is not there yet', () => {
    expect(storedWhere(offline, true, 'drive')).toBe('Všechno je uložené v tomhle prohlížeči');
    expect(afterClearing(offline, true, 'drive')).toBe(
      'Na Google Disk se teď neukládají. Když smažeš data prohlížeče, zmizí, co tam ještě není.',
    );
  });
});

describe('afterClearing', () => {
  const STAYS = 'Když smažeš data prohlížeče, zůstanou v připojeném souboru.';
  const LOST = 'Když smažeš data prohlížeče, zmizí. Zálohuj si je do souboru.';
  const ONLY_HERE = 'Stáhni si zálohu, než stránku zavřeš.';

  it.each<[string, LinkState, boolean, string]>([
    ['the file is saved', { kind: 'saved', name: 'data.json', savedAt: null }, true, STAYS],
    ['no file is linked', { kind: 'off' }, true, LOST],
    ['the browser forgot the file', { kind: 'forgotten' }, true, LOST],
    ['the data is gone from the browser storage', { kind: 'paused', name: 'data.json', gone: true }, true, ONLY_HERE],
    ['the browser storage does not hold the data', { kind: 'paused', name: 'data.json', gone: false }, true, ONLY_HERE],
    ['saving is off', { kind: 'off' }, false, ONLY_HERE],
  ])('when %s', (_case, link, storing, expected) => {
    expect(afterClearing(link, storing)).toBe(expected);
  });
});
