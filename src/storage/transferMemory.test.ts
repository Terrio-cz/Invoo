import { afterEach, describe, expect, it, vi } from 'vitest';
import { IMPORTED_ITEM_ID } from '../domain/importedItems';
import { importInvoices, type ImportedInvoice } from '../domain/importedRecords';
import { emptyParty, type Invoice } from '../domain/invoice';
import { variableSymbolFor } from '../domain/invoiceNumber';
import { deleteInvoice, saveInvoice } from '../domain/records';
import { withCheckedRows } from '../domain/uncheckedZero';
import { fixtureImported, fixtureInvoice, fixtureItem, fixtureLogo, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { DATA_KEY, loadAppData } from './appDataStorage';
import { invoiceFingerprints } from './invoiceFingerprint';
import { MemoryStorage } from './memoryStorage';
import { receiveTransfer } from './receiveTransfer';
import { readTransferMemory, TRANSFER_MEMORY_KEY } from './transferMemory';

const LATER = '2026-09-05T10:00:00.000Z';
const book = (...invoices: Invoice[]): AppData => ({ ...emptyAppData(), supplier: fixtureProfile(), invoices });
const stored = (storage: Storage) => loadAppData(storage).data;
const numbers = (storage: Storage) => stored(storage).invoices.map(({ number }) => number);
const put = (storage: Storage, data: AppData) => storage.setItem(DATA_KEY, JSON.stringify(data));
/** The data with every invoice changed, as at the address it comes from. */
const changed = (data: AppData, change: Partial<Invoice>): AppData => ({
  ...data,
  invoices: data.invoices.map((invoice) => ({ ...invoice, ...change })),
});

/** What prenos.html does with the data of the old address, read anew each time as there. */
async function transfer(storage: Storage, old: AppData) {
  const data = parseAppData(JSON.stringify(old));
  const outcome = receiveTransfer(storage, true, { state: 'ok', data, draft: null }, await invoiceFingerprints(data));
  if (outcome.result !== 'stored') throw new Error(`The transfer was refused: ${outcome.reason}`);
  return outcome.report;
}

/**
 * What the editor of invoo.cz does with a change of the invoice `number`: an automatic variable symbol follows another
 * number, and the rows of a VAT payer are checked.
 */
function edit(storage: Storage, number: string, change: Partial<Invoice>): void {
  const data = stored(storage);
  const invoice = data.invoices.find((i) => i.number === number) ?? fixtureInvoice();
  const automatic = invoice.variableSymbol === variableSymbolFor(number);
  const variableSymbol = automatic ? variableSymbolFor(change.number ?? number) : invoice.variableSymbol;
  const items = invoice.supplier.vatPayer ? withCheckedRows(invoice.items, () => 'c0ffee00') : invoice.items;
  put(storage, saveInvoice(data, { ...invoice, variableSymbol, items, ...change }, LATER));
}

const fakturoid = (number: string, overrides: Partial<ImportedInvoice> = {}) =>
  fixtureImported({
    number,
    variableSymbol: variableSymbolFor(number),
    items: [fixtureItem('Vývoj webu', '1', 100_000, 0, IMPORTED_ITEM_ID.summary)],
    ...overrides,
  });
const imported = (...invoices: ImportedInvoice[]) => importInvoices(book(), invoices, 'then');
/** The data of Invoo from before its rename, whose rows have the ids 1, 2… */
const migrated = (vatPayer: boolean): AppData => {
  const v1 = {
    number: '2026-07-001',
    issueDate: '2026-07-10',
    dueDate: '2026-07-24',
    variableSymbol: '202607001',
    bankAccount: '19-2000145399/0800',
    paymentMethod: 'Převodem',
    supplier: { name: 'Ukázka s.r.o.', street: '', city: '', ico: '', dic: '' },
    vatPayer,
    registryNote: '',
    customer: { name: 'Odběratel Test a.s.', street: '', city: '', ico: '', dic: '' },
    items: [{ quantity: '2', unit: 'h', description: 'Konzultace', unitPrice: '1200' }],
    savedAt: 'a',
    paid: false,
  };
  return parseAppData(JSON.stringify({ version: 1, customers: [], items: [], invoices: [v1] }));
};
const madeInInvoo = book(
  fixtureInvoice({
    id: '2026-07-001',
    number: '2026-07-001',
    items: [fixtureItem('Vývoj', '1', 10_000, 0, '0a1b2c3d')],
  }),
);

const NUMBER = '2026-07-001';
const OTHER_DAY: Partial<Invoice> = { issueDate: '2026-08-15' };
const OTHER_CUSTOMER: Partial<Invoice> = { customer: { ...emptyParty(), name: 'Odběratel Oprava a.s.' } };
const ORIGINS: [string, AppData][] = [
  ['imported from Fakturoid', imported(fakturoid(NUMBER))],
  ['of before the rename', migrated(false)],
  ['of before the rename, of a VAT payer', migrated(true)],
  ['made in Invoo', madeInInvoo],
];

afterEach(() => vi.unstubAllGlobals());

describe.each(ORIGINS)('a transferred invoice %s', (_, old) => {
  it.each<[string, Partial<Invoice>]>([
    ['its day was corrected', OTHER_DAY],
    ['its customer was corrected', OTHER_CUSTOMER],
    ['it got another number', { number: '2026-09-004' }],
    ['it got another number and day', { number: '2026-09-004', ...OTHER_DAY }],
  ])('is not added again after %s on invoo.cz', async (_, change) => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    edit(storage, NUMBER, change);
    const edited = stored(storage);
    const report = await transfer(storage, old);
    expect(stored(storage)).toEqual(edited);
    expect(report).toMatchObject({ invoices: 1, renumbered: [] });
  });

  it('comes back after it was deleted on invoo.cz', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    const first = stored(storage);
    put(storage, deleteInvoice(first, NUMBER));
    await transfer(storage, old);
    expect(stored(storage).invoices).toEqual(first.invoices);
  });

  it('is added next to another one written under its number since it was deleted on invoo.cz', async () => {
    // The same happens when a backup or Google Drive brings other data: the new invoice takes the id of the deleted one.
    const storage = new MemoryStorage();
    await transfer(storage, old);
    const another = fixtureInvoice({ id: NUMBER, number: NUMBER, ...OTHER_DAY, ...OTHER_CUSTOMER, note: 'Jiná' });
    put(storage, { ...stored(storage), invoices: [another] });
    const report = await transfer(storage, old);
    expect(numbers(storage).sort()).toEqual([NUMBER, `${NUMBER} (stará adresa)`]);
    expect(stored(storage).invoices).toContainEqual(another);
    expect(report.renumbered).toEqual([{ from: NUMBER, to: `${NUMBER} (stará adresa)` }]);
  });

  it('is known again in the version edited at the old address, which is then named and not added', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    const editedThere = changed(old, { note: 'Opraveno na staré adrese' });
    expect(await transfer(storage, editedThere)).toMatchObject({ kept: [{ number: NUMBER, from: NUMBER }] });
    edit(storage, NUMBER, OTHER_DAY);
    const edited = stored(storage);
    await transfer(storage, editedThere);
    expect(stored(storage)).toEqual(edited);
  });
});

it('a transferred invoice made in Invoo is known by its rows after both its day and customer were corrected', async () => {
  const storage = new MemoryStorage();
  await transfer(storage, madeInInvoo);
  edit(storage, NUMBER, { ...OTHER_DAY, ...OTHER_CUSTOMER });
  const edited = stored(storage);
  expect(await transfer(storage, madeInInvoo)).toMatchObject({ kept: [{ number: NUMBER, from: NUMBER }] });
  expect(stored(storage)).toEqual(edited);
});

describe('an invoice that now has the id a transferred import was left under', () => {
  const ico = (number: string) => ({ ...emptyParty(), name: 'Odběratel Test a.s.', ico: number });
  const old = imported(fakturoid(NUMBER, { customer: ico('00001121') }));
  /** Written again under the number after a deletion, or in data that a backup or Google Drive brought. */
  const rewritten = (change: Partial<Invoice>) =>
    fixtureInvoice({ id: NUMBER, number: NUMBER, note: 'Jiná', ...change });

  it.each<[string, Partial<Invoice>]>([
    ['the same customer on another day', { ...OTHER_DAY, customer: ico('00001121') }],
    ['a customer without an IČO on the same day', OTHER_CUSTOMER],
  ])('and is for %s is taken for it: named, and the import is not added', async (_, change) => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    put(storage, { ...stored(storage), invoices: [rewritten(change)] });
    const report = await transfer(storage, old);
    expect(numbers(storage)).toEqual([NUMBER]);
    expect(report).toMatchObject({ kept: [{ number: NUMBER, from: NUMBER }], renumbered: [] });
  });

  it('and is for a customer with another IČO on the same day is another one: the import is added, marked', async () => {
    // So is an import whose IČO was corrected on invoo.cz: the two cannot be told apart, and doubt adds.
    const storage = new MemoryStorage();
    await transfer(storage, old);
    put(storage, { ...stored(storage), invoices: [rewritten({ customer: ico('90000005') })] });
    const report = await transfer(storage, old);
    expect(numbers(storage).sort()).toEqual([NUMBER, `${NUMBER} (stará adresa)`]);
    expect(report).toMatchObject({ kept: [], renumbered: [{ from: NUMBER, to: `${NUMBER} (stará adresa)` }] });
  });
});

describe('a transferred import', () => {
  const old = imported(fakturoid(NUMBER));
  const MARKED = `${NUMBER} (stará adresa)`;

  it('comes once more, marked, when both its day and customer were changed on invoo.cz, and then no more', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    edit(storage, NUMBER, { ...OTHER_DAY, ...OTHER_CUSTOMER });
    const report = await transfer(storage, old);
    expect(report.renumbered).toEqual([{ from: NUMBER, to: MARKED }]);
    await transfer(storage, old);
    expect(numbers(storage).sort()).toEqual([NUMBER, MARKED]);
  });

  it('under a number and id that were taken is not added again after it got another number', async () => {
    const storage = new MemoryStorage();
    put(storage, book(fixtureInvoice({ id: NUMBER, number: NUMBER, ...OTHER_CUSTOMER })));
    await transfer(storage, old);
    edit(storage, MARKED, { number: '2026-09-004' });
    const edited = stored(storage);
    expect(await transfer(storage, old)).toMatchObject({ alreadyHere: 1, kept: [], renumbered: [] });
    expect(stored(storage)).toEqual(edited);
  });

  it('is told from one alike that another supplier issued, which is added', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    edit(storage, NUMBER, { number: '2026-09-004' });
    const { supplier } = fixtureInvoice();
    const other = { ...supplier, party: { ...supplier.party, name: 'Druhá firma s.r.o.' } };
    await transfer(storage, imported(fakturoid(NUMBER, { supplier: other })));
    expect(numbers(storage).sort()).toEqual([NUMBER, '2026-09-004']);
  });

  it.each<[string, Partial<ImportedInvoice>]>([
    ['one symbol agreed for all', { variableSymbol: '7' }],
    ['no symbol', { variableSymbol: '' }],
    ['the symbols of their numbers', {}],
  ])('stays apart from another one alike with %s, whichever is renumbered', async (_, symbol) => {
    const both = imported(fakturoid(NUMBER, symbol), fakturoid('2026-07-002', symbol));
    const storage = new MemoryStorage();
    await transfer(storage, both);
    edit(storage, NUMBER, { number: '2026-09-004' });
    const edited = stored(storage);
    expect(await transfer(storage, both)).toMatchObject({ alreadyHere: 2 });
    expect(stored(storage)).toEqual(edited);
  });

  it('is known by the picture of its logo, which has another id at each address', async () => {
    const withLogo = (n: number): AppData => ({
      ...changed(old, { appearance: { ...fixtureInvoice().appearance, logoId: 'logo-1' } }),
      logos: [{ id: 'logo-1', dataUrl: fixtureLogo(n) }],
    });
    const storage = new MemoryStorage();
    await transfer(storage, withLogo(1));
    edit(storage, NUMBER, OTHER_DAY);
    await transfer(storage, withLogo(1));
    expect(numbers(storage)).toEqual([NUMBER]);
    // The same invoice with another picture is another version of it: nothing remembers it, so it is added.
    await transfer(storage, withLogo(2));
    expect(numbers(storage).sort()).toEqual([NUMBER, MARKED]);
  });

  it('is remembered whatever was marked on it at the old address since', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, old);
    edit(storage, NUMBER, { ...OTHER_DAY, note: 'Opraveno' });
    const marks = { paid: true, paidAt: '2026-08-01', sentAt: '2026-07-02', savedAt: 'x' };
    const report = await transfer(storage, changed(old, marks));
    expect(numbers(storage)).toEqual([NUMBER]);
    expect(report.marked).toEqual([{ number: NUMBER, marks: ['paid', 'sent'] }]);
  });

  describe('when nothing remembers it', () => {
    it.each<[string, (storage: MemoryStorage) => void]>([
      [
        'the memory is gone, as in another browser with the same Google Drive',
        (s) => s.removeItem(TRANSFER_MEMORY_KEY),
      ],
      ['the memory is broken', (s) => s.setItem(TRANSFER_MEMORY_KEY, '{"version":1,"moved":[["short","x"]]}')],
    ])('and %s, is added once more under a marked number after its day was corrected', async (_, forget) => {
      const storage = new MemoryStorage();
      await transfer(storage, old);
      edit(storage, NUMBER, OTHER_DAY);
      forget(storage);
      const report = await transfer(storage, old);
      expect(report.renumbered).toEqual([{ from: NUMBER, to: MARKED }]);
      // What it brought this time it remembers again.
      edit(storage, MARKED, OTHER_CUSTOMER);
      await transfer(storage, old);
      expect(numbers(storage).sort()).toEqual([NUMBER, MARKED]);
    });

    it('because the browser refused to store the memory, the transfer is a success all the same', async () => {
      const storage = new MemoryStorage();
      storage.failingKeys.add(TRANSFER_MEMORY_KEY);
      expect(await transfer(storage, old)).toMatchObject({ invoices: 1 });
      expect(numbers(storage)).toEqual([NUMBER]);
      await transfer(storage, old);
      expect(numbers(storage)).toEqual([NUMBER]);
    });

    it('because the browser makes no fingerprints without https, the transfer is a success all the same', async () => {
      vi.stubGlobal('crypto', {});
      const storage = new MemoryStorage();
      expect(await transfer(storage, old)).toMatchObject({ invoices: 1 });
      expect(numbers(storage)).toEqual([NUMBER]);
      expect(storage.getItem(TRANSFER_MEMORY_KEY)).toBeNull();
    });
  });

  it('is remembered from both of two tabs that got the data before either stored it', async () => {
    const other = imported(fakturoid('2026-07-002'));
    const inOneTab = parseAppData(JSON.stringify(old));
    const inAnother = parseAppData(JSON.stringify(other));
    const [prints, otherPrints] = [await invoiceFingerprints(inOneTab), await invoiceFingerprints(inAnother)];
    const storage = new MemoryStorage();
    receiveTransfer(storage, true, { state: 'ok', data: inOneTab, draft: null }, prints);
    receiveTransfer(storage, true, { state: 'ok', data: inAnother, draft: null }, otherPrints);
    edit(storage, NUMBER, { ...OTHER_DAY, note: 'A' });
    edit(storage, '2026-07-002', { ...OTHER_DAY, note: 'B' });
    await transfer(storage, old);
    await transfer(storage, other);
    expect(numbers(storage)).toEqual(['2026-07-002', NUMBER]);
  });
});

describe('the memory of the transfers', () => {
  const PRINT = 'AAAAAAAAAAAAAAAA';

  it('holds a fingerprint of 16 characters and the id for each invoice, and no invoice data', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, imported(fakturoid(NUMBER), fakturoid('2026-07-002')));
    const text = storage.getItem(TRANSFER_MEMORY_KEY) ?? '';
    expect(text).toMatch(
      /^\{"version":1,"moved":\[\["[A-Za-z0-9+/]{16}","2026-07-002"\],\["[A-Za-z0-9+/]{16}","2026-07-001"\]\]\}$/,
    );
  });

  it('forgets the invoices that are no longer here at the next transfer', async () => {
    const storage = new MemoryStorage();
    await transfer(storage, imported(fakturoid(NUMBER), fakturoid('2026-07-002')));
    put(storage, deleteInvoice(stored(storage), NUMBER));
    await transfer(storage, imported(fakturoid('2026-07-003')));
    expect([...readTransferMemory(storage).values()].sort()).toEqual(['2026-07-002', '2026-07-003']);
  });

  it('keeps the 10 000 newest entries', async () => {
    const print = (i: number) => String(i).padStart(16, 'A');
    const storage = new MemoryStorage();
    put(storage, book(fixtureInvoice({ id: 'here', number: '001' })));
    const moved = Array.from({ length: 10_000 }, (_, i) => [print(i), 'here']);
    storage.setItem(TRANSFER_MEMORY_KEY, JSON.stringify({ version: 1, moved }));
    await transfer(storage, imported(fakturoid(NUMBER)));
    const memory = readTransferMemory(storage);
    expect([memory.size, memory.has(print(0)), memory.get(print(1)), [...memory.values()].at(-1)]).toEqual([
      10_000,
      false,
      'here',
      NUMBER,
    ]);
  });

  it.each<[string, string]>([
    ['is no JSON', '{"version":1,"moved":[['],
    [
      'has more entries than it ever writes',
      JSON.stringify({ version: 1, moved: Array<string[]>(10_001).fill([PRINT, 'a']) }),
    ],
    ['is a list', '[]'],
    ['is of another version', `{"version":2,"moved":[["${PRINT}","a"]]}`],
    ['has a map for the list', `{"version":1,"moved":{"${PRINT}":"a"}}`],
    ['has an entry that is no pair', `{"version":1,"moved":[["${PRINT}","a"],["${PRINT}"]]}`],
    ['has an entry with more in it', `{"version":1,"moved":[["${PRINT}","a","b"]]}`],
    ['has something else for a fingerprint', `{"version":1,"moved":[["${PRINT}=","a"]]}`],
    ['has a number for an id', `{"version":1,"moved":[["${PRINT}",1]]}`],
    ['has an id longer than any invoice has', `{"version":1,"moved":[["${PRINT}","${'a'.repeat(301)}"]]}`],
  ])('counts as none when the stored text %s', (_, text) => {
    const storage = new MemoryStorage();
    storage.setItem(TRANSFER_MEMORY_KEY, text);
    expect([...readTransferMemory(storage)]).toEqual([]);
  });

  it('reads what it wrote', () => {
    const storage = new MemoryStorage();
    storage.setItem(TRANSFER_MEMORY_KEY, `{"version":1,"moved":[["${PRINT}","a"]]}`);
    expect([...readTransferMemory(storage)]).toEqual([[PRINT, 'a']]);
  });
});
