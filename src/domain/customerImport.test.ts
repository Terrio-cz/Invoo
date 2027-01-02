import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';
import { CUSTOMER_LIMITS, recogniseCustomerColumns } from './customerColumns';
import { planCustomerImport } from './customerImport';
import { readCustomers } from './customerRows';
import { emptyParty, type Party } from './invoice';
import { storeMerged } from './partyMerge';
import { saveInvoice } from './records';
import { fixtureInvoice } from '../test/invoiceFixture';

const party = (overrides: Partial<Party>): Party => ({ ...emptyParty(), ...overrides });

/** The plan, and the customers once what it adds and completes is stored. */
const plan = (csv: string, saved: Party[] = []) => {
  const table = recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS));
  const result = planCustomerImport(readCustomers(table), saved);
  return { ...result, customers: storeMerged(saved, [...result.added, ...result.completed]) };
};

const INVALID_ICO = 'IČO neprošlo kontrolou, necháme ho, jak je. Oprav ho, až budeš odběrateli vystavovat fakturu.';
const INVALID_DIC =
  'České DIČ má tvar CZ a 8 až 10 číslic, tohle necháme, jak je. Oprav ho, až budeš odběrateli vystavovat fakturu.';
const REPEATED = 'V souboru jsou víckrát. Bereme řádek s platným IČO, jinak ten první.';
const SAME_NAME = 'Odběratele se stejným názvem, ale jiným nebo chybějícím IČO budeš mít v seznamu víckrát.';

describe('planCustomerImport', () => {
  it.each([
    ['commas', 'Název,Město,IČO\nUkázka s.r.o.,Praha,90000005\n'],
    ['semicolons', 'Název;Město;IČO\r\nUkázka s.r.o.;Praha;90000005\r\n'],
    ['a byte order mark', '\ufeffNázev;Město;IČO\nUkázka s.r.o.;Praha;90000005'],
    ['a sep= line', 'sep=;\nNázev;Město;IČO\nUkázka s.r.o.;Praha;90000005'],
  ])('reads a file with %s', (_, csv) => {
    expect(plan(csv)).toEqual({
      customers: [{ name: 'Ukázka s.r.o.', street: '', city: 'Praha', zip: '', ico: '90000005', dic: '' }],
      added: [{ name: 'Ukázka s.r.o.', street: '', city: 'Praha', zip: '', ico: '90000005', dic: '' }],
      completed: [],
      unchanged: 0,
      allSaved: false,
      skipped: [],
      warnings: [],
      notes: [],
    });
  });

  it('changes nothing when the same file is imported again', () => {
    const csv = 'Název;IČO\nAlfa;90000005\nBeta;12345678\nGama;12345678\nDelta;87654321\nAlfa;1121\n';
    const { customers } = plan(csv);
    const again = plan(csv, customers);
    expect(customers).toHaveLength(5);
    expect(again.customers).toEqual(customers);
    expect([again.added, again.unchanged, again.warnings]).toEqual([[], 5, []]);
  });

  it('names an added customer with an invalid IČO but not a saved one', () => {
    const saved = [party({ name: 'Alfa', ico: '12345678' })];
    const { warnings } = plan('Název;IČO\nAlfa;12345678\nBeta;87654321\n', saved);
    expect(warnings).toEqual([{ text: INVALID_ICO, names: ['Beta'] }]);
  });

  it('names a saved customer only when it takes over an invalid DIČ', () => {
    const saved = [
      party({ name: 'Alfa', ico: '90000005' }),
      party({ name: 'Beta', ico: '90000013', dic: 'CZ90000013' }),
    ];
    const { warnings } = plan('Název;Město;IČO;DIČ\nAlfa;Brno;90000005;CZ12\nBeta;Brno;90000013;CZ34\n', saved);
    expect(warnings).toEqual([{ text: INVALID_DIC, names: ['Alfa'] }]);
  });

  it('keeps two customers of the file apart that share an invalid IČO, each with it as written', () => {
    const { customers, warnings } = plan('Název;IČO\nAlfa;12345678\nBeta;123 456 78\n');
    expect(customers).toEqual([party({ name: 'Alfa', ico: '12345678' }), party({ name: 'Beta', ico: '12345678' })]);
    expect(warnings).toEqual([{ text: INVALID_ICO, names: ['Alfa', 'Beta'] }]);
  });

  it('does not take a customer for the saved one with the same invalid IČO', () => {
    const alfa = party({ name: 'Alfa', ico: '12345678' });
    const { customers, warnings } = plan('Název;Město;IČO\nBeta;Brno;12345678\n', [alfa]);
    expect(customers).toEqual([alfa, party({ name: 'Beta', city: 'Brno', ico: '12345678' })]);
    expect(warnings).toEqual([{ text: INVALID_ICO, names: ['Beta'] }]);
  });

  it('knows a customer saved with an invalid IČO by its name, whatever invalid IČO the file gives it', () => {
    const alfa = party({ name: 'Alfa', ico: '12345678' });
    const { customers, added, warnings } = plan('Název;IČO\nAlfa;87654321\n', [alfa]);
    expect(customers).toEqual([alfa]);
    expect([added, warnings]).toEqual([[], []]);
  });

  it('takes a row with an invalid IČO for the saved customer of its name with a valid one', () => {
    const alfa = party({ name: 'Alfa', ico: '90000005' });
    const { customers, added, allSaved, warnings } = plan('Název;IČO\nAlfa;12345678\n', [alfa]);
    expect(customers).toEqual([alfa]);
    expect([added, allSaved, warnings]).toEqual([[], true, []]);
  });

  it('names the saved customer that takes over an invalid DIČ from a row with an invalid IČO', () => {
    const alfa = party({ name: 'Alfa', ico: '90000005' });
    const { customers, warnings } = plan('Název;IČO;DIČ\nAlfa;12345678;CZ12\nAlfa;;CZ34\n', [alfa]);
    expect(customers).toEqual([{ ...alfa, dic: 'CZ12' }, party({ name: 'Alfa', dic: 'CZ34' })]);
    expect(warnings).toEqual([
      { text: INVALID_DIC, names: ['Alfa', 'Alfa'] },
      { text: SAME_NAME, names: ['Alfa'] },
    ]);
  });

  it.each([
    ['above', 'Alfa;12345678\nAlfa;90000005\n'],
    ['below', 'Alfa;90000005\nAlfa;12345678\n'],
  ])('adds one customer with the valid IČO when the row with an invalid one is %s it', (_, rows) => {
    const { customers, warnings, notes } = plan(`Název;IČO\n${rows}`);
    expect(customers).toEqual([party({ name: 'Alfa', ico: '90000005' })]);
    expect([warnings, notes]).toEqual([[], [{ text: REPEATED, names: ['Alfa'] }]]);
  });

  it('takes two rows of one name with different invalid IČO for one customer', () => {
    const { customers, warnings, notes } = plan('Název;IČO\nAlfa;12345678\nAlfa;87654321\n');
    expect(customers).toEqual([party({ name: 'Alfa', ico: '12345678' })]);
    expect(warnings).toEqual([{ text: INVALID_ICO, names: ['Alfa'] }]);
    expect(notes).toEqual([{ text: REPEATED, names: ['Alfa'] }]);
  });

  it('adds nobody from the same file once an invalid IČO was corrected on an invoice', () => {
    const csv = 'Název;IČO\nAlfa;12345678\n';
    const corrected = { ...fixtureInvoice().customer, name: 'Alfa', ico: '90000005' };
    const data = { invoices: [], customers: plan(csv).customers, items: [] };
    const { customers } = saveInvoice(data, fixtureInvoice({ customer: corrected }), '2026-09-02T10:00:00Z', true);
    const again = plan(csv, customers);
    expect(again.customers).toEqual([corrected]);
    expect(again.added).toEqual([]);
  });

  it('adds a customer named like the valid IČO of a saved one', () => {
    const firma = party({ name: 'Firma', ico: '90000005' });
    const { customers, added, allSaved } = plan('Název;IČO\n90000005;\n', [firma]);
    expect(customers).toEqual([firma, party({ name: '90000005' })]);
    expect([added.length, allSaved]).toEqual([1, false]);
  });

  it('warns about a name that will be in the list twice', () => {
    const saved = [party({ name: 'Ukázka s.r.o.', ico: '90000005' })];
    const { customers, warnings } = plan('Název;IČO\nUKÁZKA s.r.o.;90000013\n', saved);
    expect(customers).toHaveLength(2);
    expect(warnings).toEqual([{ text: SAME_NAME, names: ['UKÁZKA s.r.o.'] }]);
  });

  it('names the customers over the limit without other warnings about them', () => {
    const saved = Array.from({ length: 5_000 }, (_, i) => party({ name: `Uložený ${i}` }));
    const { customers, warnings } = plan('Název;IČO\nAlfa;12345678\n', saved);
    expect(customers).toEqual(saved);
    expect(warnings).toEqual([{ text: 'Invoo pojme nejvýš 5 000 odběratelů. Tihle se už nevejdou.', names: ['Alfa'] }]);
  });

  it('tells about rows left out, rows repeated and zeros added', () => {
    const long = 'x'.repeat(301);
    const { skipped, notes } = plan(
      `Seznam;;\nNázev;Město;IČO\n;Brno;\nAlfa;a;b;c\n${long};;\nBeta;;1121\nBeta znovu;;00001121\n`,
    );
    expect(skipped).toEqual([
      { text: 'Řádky nad nadpisem', names: ['Seznam'] },
      { text: 'Řádky bez názvu', names: ['řádek s údaji Brno'] },
      { text: 'Řádky s údaji navíc, nejspíš kvůli čárce v názvu', names: ['Alfa'] },
      { text: 'Řádky s příliš dlouhým textem', names: [`${'x'.repeat(40)}…`] },
    ]);
    expect(notes).toEqual([
      { text: 'Excel smazal nuly na začátku IČO, doplnili jsme je.', names: ['Beta'] },
      { text: REPEATED, names: ['Beta znovu'] },
    ]);
  });
});
