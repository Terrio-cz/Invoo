import { afterEach, describe, expect, it, vi } from 'vitest';
import { IMPORTED_ITEM_ID } from '../domain/importedItems';
import { importInvoices, type ImportedInvoice } from '../domain/importedRecords';
import { emptyParty, type Invoice, type Party } from '../domain/invoice';
import { defaultAppearance } from '../domain/invoiceAppearance';
import { nextNumber, variableSymbolFor } from '../domain/invoiceNumber';
import { logoUrl } from '../domain/logos';
import { duplicateInvoice } from '../domain/newInvoice';
import { saveInvoice } from '../domain/records';
import { withCheckedRows } from '../domain/uncheckedZero';
import { fixtureImported, fixtureInvoice, fixtureItem, fixtureLogo, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { mergeAppData } from './mergeAppData';

const party = (name: string, overrides: Partial<Party> = {}): Party => ({ ...emptyParty(), name, ...overrides });
const invoice = (number: string, overrides: Partial<Invoice> = {}) =>
  fixtureInvoice({
    id: number.replaceAll('/', '-'),
    number,
    variableSymbol: number.replace(/\D/g, '').slice(0, 10),
    ...overrides,
  });
const book = (invoices: Invoice[], overrides: Partial<AppData> = {}): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices,
  ...overrides,
});
const ids = ({ invoices }: AppData) => invoices.map(({ id }) => id);
const withLogo = (logoId: string) => ({ ...defaultAppearance(), logoId });
const numbers = ({ invoices }: AppData) => invoices.map(({ number }) => number);

/** The same number on both sides, for two customers. */
const HERE = invoice('2026-09-001', { customer: party('Zdejší s.r.o.') });
const CAME = invoice('2026-09-001', { customer: party('Přenesená a.s.'), savedAt: 'then', paid: true });
const MARKED = '2026-09-001 (stará adresa)';

afterEach(() => vi.restoreAllMocks());

describe('mergeAppData', () => {
  it('into an empty Invoo brings everything as it was', () => {
    const incoming = book([invoice('001', { appearance: withLogo('logo-3') })], {
      customers: [party('Odběratel')],
      logos: [{ id: 'logo-3', dataUrl: fixtureLogo(1) }],
      lastBackupAt: '2026-08-01',
    });
    expect(mergeAppData(emptyAppData(), incoming).data).toEqual(incoming);
  });

  it('adds the invoices whose numbers are not here among the others', () => {
    const { data } = mergeAppData(book([invoice('003'), invoice('001')]), book([invoice('002'), invoice('001')]));
    expect(numbers(data)).toEqual(['003', '002', '001']);
  });

  it('adds another invoice of a taken number under a marked one and changes neither', () => {
    const { data, report } = mergeAppData(book([HERE]), book([CAME]));
    expect(data.invoices).toHaveLength(2);
    expect(data.invoices).toContain(HERE);
    expect(data.invoices).toContainEqual({ ...CAME, id: '2026-09-001-2', number: MARKED });
    expect(report.renumbered).toEqual([{ from: '2026-09-001', to: MARKED }]);
  });

  it('numbers the next invoice as if the marked one was not there', () => {
    const { data } = mergeAppData(book([HERE]), book([CAME]));
    expect(nextNumber(data.invoices, '2026-09-20')).toBe('2026-09-002');
  });

  it('marks a second clash with the same number by another number', () => {
    const marked = invoice(MARKED, { id: 'x', customer: party('Třetí s.r.o.') });
    const { data } = mergeAppData(book([HERE, marked]), book([CAME]));
    expect(numbers(data)).toContain('2026-09-001 (stará adresa 2)');
  });

  it.each<[string, Partial<Invoice>]>([
    ['the marks the user added since', { paid: true, paidAt: '2026-09-10', sentAt: '2026-09-03', savedAt: 'later' }],
    ['rows checked since', { items: [fixtureItem('Vývoj', '10', 80_000, 0, 'another')] }],
  ])('takes an invoice that differs only by %s for the same one', (_, since) => {
    const target = book([invoice('001', since)]);
    const { data, report } = mergeAppData(target, book([invoice('001')]));
    expect(data).toBe(target);
    expect(report).toMatchObject({ invoices: 1, alreadyHere: 1, kept: [] });
  });

  it('keeps the version edited here and names its number', () => {
    const target = book([invoice('001', { note: 'Opraveno na invoo.cz' })]);
    const { data, report } = mergeAppData(target, book([invoice('001')]));
    expect(data).toBe(target);
    expect(report).toMatchObject({ alreadyHere: 0, kept: [{ number: '001', from: '001' }], renumbered: [] });
  });

  describe('for the second time', () => {
    const row = (description: string) => [fixtureItem(description, '1', 10_000, 0, '0a1b2c3d')];
    const incoming = book([{ ...CAME, items: row('Vývoj') }, invoice('2026-09-002')], {
      customers: [party('Odběratel')],
      items: [{ description: 'Vývoj', unit: 'ks', unitPriceCents: 1, vatRate: 0 }],
    });
    const first = mergeAppData(book([HERE]), incoming).data;
    const since = (change: Partial<Invoice>): AppData => ({
      ...first,
      invoices: first.invoices.map((i) => (i.number === MARKED ? { ...i, ...change } : i)),
    });

    it.each<[string, AppData]>([
      ['after nothing changed', first],
      ['after the added invoice got another number', since({ number: '2026-09-003' })],
      [
        'after its variable symbol followed the other number',
        since({ number: '2026-09-003', variableSymbol: '202609003' }),
      ],
      ['after the added invoice was edited', since({ note: 'Opraveno' })],
    ])('adds nothing %s', (_, target) => {
      expect(mergeAppData(target, incoming).data).toBe(target);
    });

    it('knows the marked invoice without a variable symbol or rows made in Invoo', () => {
      const again = book([{ ...CAME, variableSymbol: '' }]);
      const target = mergeAppData(book([HERE]), again).data;
      expect(mergeAppData(target, again).data).toBe(target);
    });

    it('names an edited invoice by the number it has now', () => {
      const target = since({ number: '2026-09-003', note: 'Opraveno' });
      expect(mergeAppData(target, incoming).report).toMatchObject({
        renumbered: [],
        kept: [{ number: '2026-09-003', from: '2026-09-001' }],
      });
    });
  });

  describe('an invoice made in Invoo and edited here', () => {
    const rows = (...rowIds: string[]) => rowIds.map((id) => fixtureItem('Vývoj', '1', 10_000, 0, id));
    const came = invoice('2026-09-001', { items: rows('0a1b2c3d') });

    it.each<[string, Partial<Invoice>]>([
      ['its customer was corrected', { customer: party('Odběratel Text a.s.') }],
      ['its date was corrected', { issueDate: '2026-09-01' }],
      ['it got a row and another number', { number: '2026-09-008', items: rows('0a1b2c3d', '4e5f6a7b') }],
      [
        'it got another number and customer',
        { number: '2026-09-008', variableSymbol: '202609008', customer: party('Odběratel Text a.s.') },
      ],
    ])('is not added again after %s', (_, edit) => {
      const target = book([{ ...came, ...edit }]);
      expect(mergeAppData(target, book([came])).data).toBe(target);
    });

    it.each<[string, Invoice, Invoice[]]>([
      // An unsaved invoice taken along can be finished at both addresses.
      [
        'finished from one unsaved invoice for two customers on two days',
        invoice('001', { items: rows('0a1b2c3d'), customer: party('A'), issueDate: '2026-09-03' }),
        [invoice('001', { items: rows('0a1b2c3d'), customer: party('B') })],
      ],
      // Two tabs held one unsaved invoice; which of the two was renumbered here is not certain.
      [
        'made from one unsaved invoice in two tabs',
        invoice('005', { id: 'other', items: rows('0a1b2c3d') }),
        [
          invoice('001', { items: rows('0a1b2c3d'), customer: party('A') }),
          invoice('002', { items: rows('0a1b2c3d'), customer: party('B') }),
        ],
      ],
    ])('keeps every one of those %s', (_, here, coming) => {
      expect(mergeAppData(book([here]), book(coming)).data.invoices).toHaveLength(1 + coming.length);
    });

    it('keeps the invoice whose only match belongs to another one', () => {
      const here = invoice('001', { items: rows('0a1b2c3d') });
      const coming = [invoice('001', { items: rows('4e5f6a7b') }), invoice('002', { items: rows('0a1b2c3d') })];
      expect(numbers(mergeAppData(book([here]), book(coming)).data)).toEqual(['002', '001']);
    });

    it('keeps the copy of an invoice for the same customer on the same day', () => {
      let n = 0;
      const newId = () => `0000000${(n += 1)}`;
      const copy = duplicateInvoice(came, { invoices: [came], supplier: null }, came.issueDate, newId);
      expect(copy.customer).toEqual(came.customer);
      const { data } = mergeAppData(book([came]), book([came, { ...copy, number: '2026-09-002', id: '2026-09-002' }]));
      expect(numbers(data)).toEqual(['2026-09-002', '2026-09-001']);
      // Nor is the copy taken for its source once the source has another number here.
      const renumbered = book([{ ...came, number: '2026-09-009' }]);
      expect(mergeAppData(renumbered, book([copy])).data.invoices).toHaveLength(2);
    });
  });

  describe('an imported invoice renumbered here', () => {
    const LATER = '2026-09-02T10:00:00.000Z';
    /** What the editor does with a changed number: an automatic variable symbol follows it, and the rest is saved. */
    const renumber = (data: AppData, from: string, number: string): AppData => {
      const edited = data.invoices.find((i) => i.number === from) ?? fixtureInvoice();
      const automatic = edited.variableSymbol === variableSymbolFor(from);
      const variableSymbol = automatic ? variableSymbolFor(number) : edited.variableSymbol;
      const items = edited.supplier.vatPayer ? withCheckedRows(edited.items, () => 'c0ffee00') : edited.items;
      return saveInvoice(data, { ...edited, number, variableSymbol, items }, LATER);
    };
    const migrated = (vatPayer: boolean): AppData => {
      const v1 = {
        number: '2025-03-001',
        issueDate: '2025-03-10',
        dueDate: '2025-03-24',
        variableSymbol: '202503001',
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
    const fakturoid = (number: string, overrides: Partial<ImportedInvoice> = {}) =>
      fixtureImported({
        number,
        variableSymbol: variableSymbolFor(number),
        items: [fixtureItem('Vývoj webu', '1', 100_000, 0, IMPORTED_ITEM_ID.summary)],
        ...overrides,
      });
    const importedBook = (...invoices: ImportedInvoice[]) => importInvoices(book([]), invoices, 'then');

    it.each<[string, AppData, string]>([
      ['from Fakturoid', importedBook(fakturoid('2026-07-001')), '2026-07-001'],
      ['of before the rename', migrated(false), '2025-03-001'],
      ['of before the rename, of a VAT payer whose rows the editor then checked', migrated(true), '2025-03-001'],
      ['with a symbol of its own', importedBook(fakturoid('2026-07-001', { variableSymbol: '7' })), '2026-07-001'],
    ])('is not added again: %s', (_, incoming, number) => {
      const target = renumber(mergeAppData(book([HERE]), incoming).data, number, '2026-09-004');
      const { data, report } = mergeAppData(target, incoming);
      expect(data).toBe(target);
      expect(report).toMatchObject({ alreadyHere: 1, kept: [] });
    });

    it('is not added again when it came under a number and id that were taken', () => {
      const incoming = importedBook(fakturoid('2026-09-001', { customer: party('Přenesená a.s.') }));
      const first = mergeAppData(book([HERE]), incoming).data;
      const target = renumber(first, MARKED, '2026-09-004');
      expect(mergeAppData(target, incoming).data).toBe(target);
    });

    it('is not added again when the editor completed its supplier', () => {
      const incoming = migrated(false);
      const target = renumber(mergeAppData(book([HERE]), incoming).data, '2025-03-001', '2026-09-004');
      const complete = (i: Invoice): Invoice => ({
        ...i,
        supplier: { ...i.supplier, party: { ...i.supplier.party, ico: '00001121', city: 'Praha' } },
      });
      const completed = { ...target, invoices: target.invoices.map((i) => (i === HERE ? i : complete(i))) };
      expect(mergeAppData(completed, incoming).data).toBe(completed);
    });

    it('stays apart from one alike whose number only looks the same in an address', () => {
      const first = importedBook(fakturoid('2026/1', { variableSymbol: '7' }));
      const second = importedBook(fakturoid('2026-1', { variableSymbol: '7' }));
      expect(ids(first)).toEqual(ids(second));
      expect(mergeAppData(first, second).data.invoices).toHaveLength(2);
    });

    it('stays apart from one alike that another supplier issued', () => {
      const incoming = importedBook(fakturoid('2026-07-001'));
      const target = renumber(mergeAppData(book([HERE]), incoming).data, '2026-07-001', '2026-09-004');
      const { supplier } = fixtureInvoice();
      const another = fakturoid('2026-07-001', {
        supplier: { ...supplier, party: { ...supplier.party, name: 'Druhá firma s.r.o.' } },
      });
      expect(mergeAppData(target, importedBook(another)).data.invoices).toHaveLength(3);
    });

    it('is matched once, so a second one alike is added', () => {
      const alike = (number: string) => fakturoid(number, { variableSymbol: '7' });
      const [came] = importedBook(alike('2026/1')).invoices;
      const { supplier } = fixtureInvoice();
      const other = { ...supplier, party: { ...supplier.party, name: 'Druhá firma s.r.o.' } };
      const target = book([
        { ...(came ?? HERE), id: '2026-1-2', number: '2026-09-004', supplier: other },
        { ...(came ?? HERE), id: '2026-1-3', number: '2026-09-005' },
      ]);
      const { data, report } = mergeAppData(target, importedBook(alike('2026/1'), alike('2026-1')));
      expect(report.alreadyHere).toBe(1);
      expect(data.invoices).toHaveLength(3);
    });

    it.each<[string, Partial<ImportedInvoice>]>([
      ['one symbol agreed for all', { variableSymbol: '7' }],
      ['no symbol', { variableSymbol: '' }],
      ['the symbols of their numbers', {}],
    ])('two alike with %s stay two, whatever is renumbered', (_, symbol) => {
      const both = importedBook(fakturoid('2026-07-001', symbol), fakturoid('2026-07-002', symbol));
      const second = importedBook(fakturoid('2026-07-002', symbol));
      const first = importedBook(fakturoid('2026-07-001', symbol));
      expect(mergeAppData(first, second).data.invoices).toHaveLength(2);
      expect(mergeAppData(renumber(first, '2026-07-001', '2026-09-004'), second).data.invoices).toHaveLength(2);
      const target = renumber(mergeAppData(book([HERE]), both).data, '2026-07-001', '2026-09-004');
      expect(mergeAppData(target, both).data).toBe(target);
    });
  });

  it('adds invoices that say the same when no variable symbol tells them apart', () => {
    const { data } = mergeAppData(
      book([invoice('001', { variableSymbol: '' })]),
      book([invoice('002', { variableSymbol: '' })]),
    );
    expect(numbers(data)).toEqual(['002', '001']);
  });

  it('adds an invoice that says the same as another one but was written apart', () => {
    // One customer, one day, one variable symbol agreed for all invoices.
    const written = (number: string, rowId: string) =>
      invoice(number, { variableSymbol: '7', items: [fixtureItem('Vývoj', '1', 10_000, 0, rowId)] });
    const { data } = mergeAppData(book([written('001', '0a1b2c3d')]), book([written('002', '4e5f6a7b')]));
    expect(numbers(data)).toEqual(['002', '001']);
  });

  it('matches one stored invoice with one that came, the one of its own number first', () => {
    // All three say the same under one variable symbol, as when the user set it by hand.
    const same = (number: string) => invoice(number, { variableSymbol: '7' });
    const { data } = mergeAppData(book([same('002')]), book([same('001'), same('002'), same('003')]));
    expect(numbers(data)).toEqual(['003', '002', '001']);
  });

  it('gives a new id only to the invoice whose id is taken', () => {
    const target = book([invoice('2026/1', { id: '2026-1', customer: party('Zdejší s.r.o.') })]);
    const incoming = book([invoice('2026-1', { customer: party('A') }), invoice('2026-1-2', { customer: party('B') })]);
    const { data, report } = mergeAppData(target, incoming);
    expect(data.invoices.map(({ number, id }) => [number, id]).sort()).toEqual([
      ['2026-1', '2026-1-3'],
      ['2026-1-2', '2026-1-2'],
      ['2026/1', '2026-1'],
    ]);
    expect([...report.movedIds]).toEqual([['2026-1', '2026-1-3']]);
  });

  it('leads from the id of an invoice taken over before to its id here', () => {
    const { report } = mergeAppData(book([invoice('001', { id: 'here' })]), book([invoice('001', { id: 'there' })]));
    expect([...report.movedIds]).toEqual([['there', 'here']]);
  });

  describe('logos', () => {
    it('keeps the picture of every invoice though both sides call theirs logo-1', () => {
      const target = book([invoice('001', { appearance: withLogo('logo-1') })], {
        logos: [{ id: 'logo-1', dataUrl: fixtureLogo(1) }],
      });
      const incoming = book([invoice('002', { appearance: withLogo('logo-1') })], {
        logos: [{ id: 'logo-1', dataUrl: fixtureLogo(2) }],
      });
      const { data } = mergeAppData(target, incoming);
      expect(data.invoices.map((i) => [i.number, logoUrl(data.logos, i.appearance.logoId)])).toEqual([
        ['002', fixtureLogo(2)],
        ['001', fixtureLogo(1)],
      ]);
    });

    it('tells an invoice with another picture under the same id from the one here', () => {
      const side = (n: number) =>
        book([invoice('001', { appearance: withLogo('logo-1') })], {
          logos: [{ id: 'logo-1', dataUrl: fixtureLogo(n) }],
        });
      expect(mergeAppData(side(1), side(2)).report.kept).toEqual([{ number: '001', from: '001' }]);
    });

    it('brings an invoice without its logo when there are 20 others, and says so', () => {
      const logos = Array.from({ length: 20 }, (_, i) => ({ id: `logo-${i + 1}`, dataUrl: fixtureLogo(i) }));
      const target = book(
        logos.map(({ id }, i) => invoice(`1${i}`, { appearance: withLogo(id) })),
        { logos },
      );
      const incoming = book(
        [invoice('01', { appearance: withLogo('logo-1') }), invoice('02', { appearance: withLogo('logo-2') })],
        {
          logos: [
            { id: 'logo-1', dataUrl: fixtureLogo(99) },
            { id: 'logo-2', dataUrl: fixtureLogo(0) },
          ],
        },
      );
      const { data, report } = mergeAppData(target, incoming);
      const logoOf = (number: string) => data.invoices.find((i) => i.number === number)?.appearance.logoId;
      expect([logoOf('01'), logoOf('02'), report.withoutLogo]).toEqual([null, 'logo-1', 1]);
    });
  });

  it('keeps the details of the user, customers and items here and adds the missing ones', () => {
    const item = (description: string, unitPriceCents: number) => ({
      description,
      unit: 'ks',
      unitPriceCents,
      vatRate: 0 as const,
    });
    const target = book([], {
      supplier: fixtureProfile({ email: 'tady@example.test' }),
      customers: [party('Firma', { ico: '00001121', city: 'Brno' })],
      items: [item('Vývoj', 2)],
    });
    const incoming = book([], {
      supplier: fixtureProfile({ email: 'tam@example.test' }),
      customers: [party('Firma jinak', { ico: '000 01 121' }), party('Nová')],
      items: [item(' vývoj ', 1), item('Kurz', 3)],
    });
    const { data, report } = mergeAppData(target, incoming);
    expect(data.supplier?.email).toBe('tady@example.test');
    expect(report.profile).toBe('kept');
    expect(data.customers.map(({ name, city }) => [name, city])).toEqual([
      ['Firma', 'Brno'],
      ['Nová', ''],
    ]);
    expect(data.items.map(({ description, unitPriceCents }) => [description, unitPriceCents])).toEqual([
      ['Vývoj', 2],
      ['Kurz', 3],
    ]);
  });

  it('takes the details of the user with their logo when there are none here', () => {
    const target = book([invoice('001', { appearance: withLogo('logo-1') })], {
      supplier: null,
      logos: [{ id: 'logo-1', dataUrl: fixtureLogo(1) }],
    });
    const incoming = book([], {
      supplier: fixtureProfile({ email: 'tam@example.test', appearance: withLogo('logo-1') }),
      logos: [{ id: 'logo-1', dataUrl: fixtureLogo(2) }],
    });
    const { data, report } = mergeAppData(target, incoming);
    expect(data.supplier?.email).toBe('tam@example.test');
    expect(logoUrl(data.logos, data.supplier?.appearance.logoId ?? null)).toBe(fixtureLogo(2));
    expect(report.profile).toBe('taken');
  });

  it('adds customers only up to the limit, those here first', () => {
    const many = (count: number, name: string) => Array.from({ length: count }, (_, i) => party(`${name} ${i}`));
    const target = book([], { customers: many(4_999, 'Zdejší') });
    const { data } = mergeAppData(target, book([], { customers: many(2, 'Nový') }));
    expect(data.customers).toHaveLength(5_000);
    expect(data.customers.at(-1)?.name).toBe('Nový 0');
  });

  it.each<[string | null, string | null, string | null]>([
    ['2026-08-01', '2026-07-01', '2026-07-01'],
    ['2026-07-01', '2026-08-01', '2026-07-01'],
    ['2026-08-01', null, null],
    [null, '2026-08-01', null],
  ])('after backups of %s here and %s there counts on the one of %s', (here, there, expected) => {
    const { data } = mergeAppData(
      book([invoice('001')], { lastBackupAt: here }),
      book([invoice('002')], { lastBackupAt: there }),
    );
    expect(data.lastBackupAt).toBe(expected);
  });

  describe('numbers that differ only in spaces', () => {
    const here = book([invoice('001', { customer: party('A') })]);
    const alike = (count: number) =>
      book(
        Array.from({ length: count }, (_, i) =>
          invoice(`001${' '.repeat(i % 250)}${'\t'.repeat(Math.floor(i / 250))}`, {
            id: `f-${i}`,
            customer: party('B'),
          }),
        ),
      );

    it('are each marked apart and known again', () => {
      const first = mergeAppData(here, alike(9_999)).data;
      expect(new Set(numbers(first)).size).toBe(10_000);
      expect(numbers(first)).toContain('001 (stará adresa 9999)');
      expect(mergeAppData(first, alike(9_999)).data).toBe(first);
    });

    it('take twice the work when there are twice as many, not four times', () => {
      const lookups = (count: number) => {
        const has = vi.spyOn(Set.prototype, 'has');
        mergeAppData(here, alike(count));
        const { length } = has.mock.calls;
        has.mockRestore();
        return length;
      };
      expect(lookups(400) / lookups(200)).toBeLessThan(2.5);
    });
  });

  it('fills the last free place among 10 000 invoices but refuses one more', () => {
    const many = book(Array.from({ length: 9_999 }, (_, i) => invoice(`f-${i}`)));
    expect(mergeAppData(many, book([invoice('a')])).data.invoices).toHaveLength(10_000);
    expect(() => mergeAppData(many, book([invoice('a'), invoice('b')]))).toThrow('Tolik faktur se do Invoo nevejde');
  });
});
