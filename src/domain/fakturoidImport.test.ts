import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import { parseAppData } from '../storage/appDataSchema';
import { fakturoidRows, fakturoidTable, nonPayerCells, type FakturoidCells } from '../test/fakturoidFixture';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../test/invoiceFixture';
import { readFakturoidExport } from './fakturoidExport';
import { planFakturoidImport } from './fakturoidImport';
import { importInvoices } from './importedRecords';
import { createBlankInvoice } from './newInvoice';
import { vatTurnover } from './vatTurnover';

const TODAY = '2026-12-15';
const NOW = '2026-12-15T10:00:00.000Z';

const plan = (rows: FakturoidCells[], data: Partial<AppData> = {}) =>
  planFakturoidImport(fakturoidRows(...rows), { ...emptyAppData(), ...data }, TODAY);

const profileWith = (ico: string, vatPayer: boolean) => {
  const base = fixtureProfile();
  return { supplier: { ...base, vatPayer, party: { ...base.party, ico } } };
};

/** The invoice of the fixture row as the user may have it already: the same number, customer and total. */
const namesake = (ico = '00001121', totalCents = 121_000) =>
  fixtureInvoice({
    number: '2026-09-001',
    customer: { ...fixtureInvoice().customer, ico },
    items: [fixtureItem('Vývoj', '1', totalCents)],
  });

const EXEMPT: FakturoidCells = { Subtotal: '500,00', Total: '500,00', 'Remaining amount': '500,00', Vat: '0.0' };

describe('planFakturoidImport', () => {
  it('sums up the invoices to import', () => {
    const { invoices, firstDate, lastDate, totalCents, newCustomers, skippedCount } = plan([
      { Number: '2026-09-002', 'Issued on': '2026-09-20' },
      { Number: '2026-08-001', 'Issued on': '2026-08-03', Subtotal: '100,00', Total: '121,00' },
    ]);
    expect(invoices.map(({ number }) => number)).toEqual(['2026-09-002', '2026-08-001']);
    expect({ firstDate, lastDate, totalCents, newCustomers, skippedCount }).toEqual({
      firstDate: '2026-08-03',
      lastDate: '2026-09-20',
      totalCents: 133_100,
      newCustomers: 1,
      skippedCount: 0,
    });
  });

  it('lists every row it leaves out under its reason', () => {
    const [head = [], ...rows] = fakturoidTable(
      { Number: '2026-09-001' },
      { Number: '2026-09-002' },
      { Number: '2026-09-002' },
      { Number: '2026-09-003', Currency: 'EUR' },
      { Number: '2026-09-004', Currency: 'peníze' },
      { Number: '' },
    );
    const short = (rows[0] ?? []).slice(1);
    const { invoices, skipped, skippedCount } = planFakturoidImport(
      readFakturoidExport([head, ...rows, short]),
      { ...emptyAppData(), invoices: [namesake()] },
      TODAY,
    );
    expect(invoices.map(({ number }) => number)).toEqual(['2026-09-002']);
    expect(skipped).toEqual([
      { text: 'Faktury, které už v Invoo máš (zůstanou beze změny)', numbers: ['2026-09-001'] },
      { text: 'Čísla, která jsou v souboru víckrát (bereme jen první fakturu)', numbers: ['2026-09-002'] },
      { text: 'Faktury v jiné měně než v korunách', numbers: ['2026-09-003 (EUR)', '2026-09-004'] },
      { text: 'Poškozené řádky a řádky bez čísla faktury', numbers: ['řádek 7', 'řádek 8'] },
    ]);
    expect(skippedCount).toBe(6);
  });

  it.each([
    ['another customer', namesake('90000005')],
    ['another total', namesake('00001121', 121_001)],
  ])('warns when the number belongs to a saved invoice with %s', (_, stored) => {
    const { invoices, skipped, warnings } = plan([{}], { invoices: [stored] });
    expect(invoices).toEqual([]);
    expect(skipped).toEqual([{ text: 'Čísla, pod kterými už máš v Invoo jinou fakturu', numbers: ['2026-09-001'] }]);
    expect(warnings).toEqual([
      {
        text: 'Pod těmito čísly už máš v Invoo jiné faktury (jiný odběratel nebo částka). Ty z Fakturoidu nepřidáme, zkontroluj je.',
        numbers: ['2026-09-001'],
      },
    ]);
  });

  it('knows the customer of a saved invoice by an IČO written with spaces', () => {
    expect(plan([{}], { invoices: [namesake('000 01 121')] }).warnings).toEqual([]);
  });

  it('tells a supplier with a DIČ but no VAT what to do when they do pay VAT', () => {
    expect(plan([EXEMPT]).warnings).toEqual([
      {
        text: 'Na fakturách máš DIČ, ale žádné DPH, proto je přidáme jako faktury neplátce DPH. Pokud jsi plátce, nejdřív si to v Nastavení ulož.',
        numbers: [],
      },
    ]);
  });

  it('warns that the next number is taken by a cancelled invoice', () => {
    const { warnings } = plan([
      { Number: '2026-12-004', 'Issued on': '2026-12-01' },
      { Number: '2026-12-005', Status: 'cancelled' },
    ]);
    expect(warnings).toEqual([
      { text: 'Příští faktuře dej číslo 2026-12-006. Nižší číslo už má některá z přeskočených faktur.', numbers: [] },
    ]);
  });

  it('says nothing about numbers when the next one is free', () => {
    const rows = [{ Number: '2026-12-006' }, { Number: '2026-12-005', Status: 'cancelled' }];
    expect(plan(rows).warnings).toEqual([]);
  });

  it.each<[string, Partial<AppData>, boolean]>([
    ['a non-payer without a saved profile', {}, false],
    ['a non-payer when the profile with this IČO says so', profileWith('90000005', false), false],
    ['a payer when the profile with this IČO says so', profileWith('90000005', true), true],
    ['a non-payer when the profile is of another IČO', profileWith('00001121', true), false],
  ])('takes a supplier with a DIČ but no VAT for %s', (_, data, vatPayer) => {
    expect(plan([EXEMPT], data).supplier?.vatPayer).toBe(vatPayer);
  });

  it('takes an invoice without VAT for a payer’s one when another invoice has VAT, whatever the profile says', () => {
    const { invoices, warnings } = plan(
      [{ ...EXEMPT, Number: '2026-08-001' }, { Number: '2026-09-001' }],
      profileWith('90000005', false),
    );
    expect(invoices.map(({ supplier }) => supplier.vatPayer)).toEqual([true, true]);
    expect(warnings).toEqual([]);
  });

  it('names the invoices the user should check', () => {
    const { warnings, notes } = plan(
      [
        { Number: '2026-09-001', 'Remaining amount': '710,00' },
        { Number: '2026-09-002', 'Tax document': 'true', Related: '123' },
        { Number: '2026-09-003', Status: 'uncollectible' },
      ],
      profileWith('90000005', true),
    );
    expect(warnings.map(({ numbers }) => numbers)).toEqual([['2026-09-001'], ['2026-09-002']]);
    expect(notes).toEqual([
      { text: 'Fakturoid je vede jako nedobytné, tady budou nezaplacené.', numbers: ['2026-09-003'] },
    ]);
  });

  it('warns that invoices of an older IČO are left out when no details are saved', () => {
    const { warnings } = plan([
      { Number: '2026-09-001', 'Issued on': '2026-09-02' },
      { Number: '2024-05-001', 'Issued on': '2024-05-02', 'Your registration no': '00001121' },
    ]);
    expect(warnings).toEqual([
      {
        text:
          'Na těchto fakturách je jiné tvoje IČO než na nejnovější faktuře. Nezapočítají se do obratu pro DPH ani do ' +
          'příjmů pro daňové přiznání. Zkontroluj, které IČO platí, a ulož ho v Nastavení.',
        numbers: ['2024-05-001'],
      },
    ]);
  });

  it('keeps the warning about a DIČ without VAT for a second import when no details are saved', () => {
    const first = importInvoices(emptyAppData(), plan([{ ...EXEMPT, Number: '2026-08-001' }]).invoices, NOW);
    const { warnings, notes } = plan([{ ...EXEMPT, Number: '2026-09-001' }], first);
    expect(warnings.map(({ text }) => text)).toEqual([
      'Na fakturách máš DIČ, ale žádné DPH, proto je přidáme jako faktury neplátce DPH. Pokud jsi plátce, nejdřív si to v Nastavení ulož.',
    ]);
    expect(notes).toEqual([]);
  });

  it('knows a payer from the first import when the second one has no VAT and no details are saved', () => {
    const first = importInvoices(emptyAppData(), plan([{ Number: '2026-08-001' }]).invoices, NOW);
    const { invoices, warnings } = plan([{ ...EXEMPT, Number: '2026-09-001' }], first);
    expect(invoices.map(({ supplier }) => supplier.vatPayer)).toEqual([true]);
    expect(warnings).toEqual([]);
  });

  it('trusts saved non-payer details over an older invoice of a payer', () => {
    const first = importInvoices(emptyAppData(), plan([{ Number: '2026-08-001' }]).invoices, NOW);
    const data = { ...first, ...profileWith('90000005', false) };
    const { invoices, warnings, notes } = plan([{ ...EXEMPT, Number: '2026-09-001' }], data);
    expect(invoices.map(({ supplier }) => supplier.vatPayer)).toEqual([false]);
    expect(warnings).toEqual([]);
    expect(notes).toEqual([
      {
        text: 'Na fakturách máš DIČ, ale žádné DPH. Podle Nastavení je přidáme jako faktury neplátce DPH.',
        numbers: [],
      },
    ]);
  });

  it('warns that invoices of another IČO than the saved one are left out', () => {
    const [warning] = plan([{}], profileWith('00001121', true)).warnings;
    expect(warning?.text).toContain('obratu pro DPH ani do příjmů pro daňové přiznání');
    expect(warning?.numbers).toEqual(['2026-09-001']);
  });

  it('says before the confirmation that the invoices do not fit', () => {
    const invoices = Array.from({ length: 10_000 }, (_, i) => fixtureInvoice({ id: `f-${i}`, number: `f-${i}` }));
    expect(plan([{}], { invoices }).problem).toContain('Tolik faktur se do Invoo nevejde');
  });
});

describe('an imported file', () => {
  it('counts a proforma and its final invoice once in the turnover', () => {
    const { invoices } = plan([
      { ...nonPayerCells('1000,00'), Number: 'Z-1', Proforma: 'true' },
      { ...nonPayerCells('1000,00'), Number: '2026-09-001' },
    ]);
    const data = importInvoices(emptyAppData(), invoices, NOW);
    expect(vatTurnover(data.invoices, '90000005', TODAY).current.cents).toBe(100_000);
  });

  it('gives the next new invoice the supplier of the newest import, not of the highest number', () => {
    const { invoices } = plan([
      { ...EXEMPT, Number: 'FV2019-012', 'Issued on': '2019-05-02', 'Your city': 'Brno' },
      { ...EXEMPT, Number: '2026-0012', 'Issued on': '2026-05-02', 'Your city': 'Praha' },
    ]);
    const data = importInvoices(emptyAppData(), invoices, NOW);
    const next = createBlankInvoice(data, TODAY, () => 'row');
    expect(next.supplier.party.city).toBe('Praha');
    expect(next.items[0]?.vatRate).toBe(0);
  });

  it('loads again as a backup whatever its texts hold', () => {
    const long = '😀'.repeat(200);
    const { invoices } = plan([
      { Number: '__proto__', Subject: long, 'Client name': '<img src=x onerror=alert(1)>', 'Bank account': '=1+1' },
      { Number: '../../?#', 'Payment method human': long, Subject: '', 'Client country': '\u202eAT\u0007' },
      { Number: '😀', 'Sent at': 'včera', 'Variable symbol': '-1', 'Paid on': '9999-99-99' },
      { Number: 'x'.repeat(300), Subject: '', 'Due on': '', Due: '3650' },
    ]);
    expect(invoices).toHaveLength(4);
    const data = importInvoices(emptyAppData(), invoices, NOW);
    expect(parseAppData(JSON.stringify(data))).toEqual(data);
  });
});
