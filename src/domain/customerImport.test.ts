import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvReader';
import { CUSTOMER_LIMITS, recogniseCustomerColumns } from './customerColumns';
import { planCustomerImport } from './customerImport';
import { readCustomers } from './customerRows';
import { emptyParty, type Party } from './invoice';
import { mergeParties } from './partyMerge';

const party = (overrides: Partial<Party>): Party => ({ ...emptyParty(), ...overrides });

/** The plan, and the customers once what it adds and completes is stored. */
const plan = (csv: string, saved: Party[] = []) => {
  const table = recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS));
  const result = planCustomerImport(readCustomers(table, {}), saved);
  return { ...result, customers: mergeParties(saved, [...result.added, ...result.completed]).customers };
};

const SHARED_ICO = 'Stejné neplatné IČO má víc odběratelů. Zůstane prázdné, doplň ho.';
const INVALID_ICO = 'IČO neprošlo kontrolou. Necháme ho, jak je, zkontroluj ho.';
const INVALID_DIC = 'České DIČ má tvar CZ a 8 až 10 číslic. Necháme ho, jak je, zkontroluj ho.';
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

  it('blanks an invalid IČO two customers of the file share', () => {
    const { customers, warnings } = plan('Název;IČO\nAlfa;12345678\nBeta;123 456 78\n');
    expect(customers).toEqual([party({ name: 'Alfa' }), party({ name: 'Beta' })]);
    expect(warnings).toEqual([{ text: SHARED_ICO, names: ['Alfa', 'Beta'] }]);
  });

  it('blanks a DIČ made of the shared IČO but no other', () => {
    const { customers, warnings } = plan(
      'Název;IČO;DIČ\nAlfa;12345678;12345678\nBeta;12345678;CZ12345678\nGama;12345678;CZ90000005\n',
    );
    expect(customers).toEqual([
      party({ name: 'Alfa' }),
      party({ name: 'Beta' }),
      party({ name: 'Gama', dic: 'CZ90000005' }),
    ]);
    expect(warnings).toEqual([{ text: SHARED_ICO, names: ['Alfa', 'Beta', 'Gama'] }]);
  });

  it('does not take a customer for the saved one with the same invalid IČO', () => {
    const alfa = party({ name: 'Alfa', ico: '12345678' });
    const { customers, warnings } = plan('Název;Město;IČO\nBeta;Brno;12345678\n', [alfa]);
    expect(customers).toEqual([alfa, party({ name: 'Beta', city: 'Brno' })]);
    expect(warnings).toEqual([{ text: SHARED_ICO, names: ['Beta'] }]);
  });

  it('still knows the saved customer when the file gives their invalid IČO to somebody else too', () => {
    const alfa = party({ name: 'Alfa', ico: '12345678' });
    const { customers } = plan('Název;IČO\nAlfa;12345678\nBeta;12345678\n', [alfa]);
    expect(customers).toEqual([alfa, party({ name: 'Beta' })]);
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
      { text: 'V souboru jsou víckrát, bereme první řádek.', names: ['Beta znovu'] },
    ]);
  });
});
