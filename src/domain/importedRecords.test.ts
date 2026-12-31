import { describe, expect, it } from 'vitest';
import { emptyAppData } from '../storage/appData';
import { fixtureImported, fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { importInvoices, mergeCustomers, type ImportedInvoice } from './importedRecords';
import { emptyParty, type Party } from './invoice';

const NOW = '2026-12-15T10:00:00.000Z';

const party = (overrides: Partial<Party>): Party => ({ ...emptyParty(), ...overrides });

const incoming = (number: string, overrides: Partial<ImportedInvoice> = {}) =>
  fixtureImported({ number, ...overrides });

describe('importInvoices', () => {
  it('adds the invoices behind newer numbers and leaves everything stored as it was', () => {
    const stored = fixtureInvoice({ id: '2026-10-001', number: '2026-10-001', savedAt: 'earlier' });
    const catalog = [{ description: 'Vývoj', unit: 'h', unitPriceCents: 90_000, vatRate: 21 as const }];
    const data = { ...emptyAppData(), supplier: fixtureProfile(), invoices: [stored], items: catalog };
    const next = importInvoices(data, [incoming('2025-01-001'), incoming('2026-11-001')], NOW);
    expect(next.invoices.map(({ id, savedAt }) => [id, savedAt])).toEqual([
      ['2026-11-001', NOW],
      ['2026-10-001', 'earlier'],
      ['2025-01-001', NOW],
    ]);
    expect(next.invoices[1]).toBe(stored);
    expect(next.supplier).toBe(data.supplier);
    expect(next.items).toBe(catalog);
  });

  it('gives numbers that look the same in an address their own ids', () => {
    const data = { ...emptyAppData(), invoices: [fixtureInvoice({ id: '2026-1-2', number: '2026-1-2' })] };
    const next = importInvoices(
      data,
      [incoming('2026/1'), incoming('2026 1'), incoming('2026.1'), incoming('2026_1')],
      NOW,
    );
    expect(next.invoices.map(({ id }) => id).sort()).toEqual([
      '2026-1',
      '2026-1-2',
      '2026-1-3',
      '2026-1-4',
      '2026-1-5',
    ]);
  });

  it('stores 2026-1000 above 2026-999', () => {
    const { invoices } = importInvoices(emptyAppData(), [incoming('2026-999'), incoming('2026-1000')], NOW);
    expect(invoices.map(({ number }) => number)).toEqual(['2026-1000', '2026-999']);
  });

  it('adds nothing when one of the numbers is taken', () => {
    const data = { ...emptyAppData(), invoices: [fixtureInvoice()] };
    expect(() => importInvoices(data, [incoming('2025-01-001'), incoming('2026-09-001')], NOW)).toThrow(
      'Faktura s číslem 2026-09-001 už v Invoo je.',
    );
  });

  it('fills the last free place among 10 000 invoices but refuses one more', () => {
    const invoices = Array.from({ length: 9_999 }, (_, i) => fixtureInvoice({ id: `f-${i}`, number: `f-${i}` }));
    const data = { ...emptyAppData(), invoices };
    expect(importInvoices(data, [incoming('n-1')], NOW).invoices).toHaveLength(10_000);
    expect(() => importInvoices(data, [incoming('n-1'), incoming('n-2')], NOW)).toThrow(
      'Tolik faktur se do Invoo nevejde',
    );
  });
});

describe('mergeCustomers', () => {
  const saved = party({ name: 'Moje jméno pro ně', street: 'Nová 2', city: 'Praha', ico: '00001121' });
  const fromFile = party({
    name: 'Odběratel Test a.s.',
    street: 'Stará 1',
    city: 'Brno',
    zip: '602 00',
    ico: '00001121',
    dic: 'CZ00001121',
  });

  it('keeps the details of a saved customer and fills in only the missing DIČ', () => {
    const { customers, added } = mergeCustomers([saved], [incoming('1', { customer: fromFile })]);
    expect(customers).toEqual([{ ...saved, dic: 'CZ00001121' }]);
    expect(added).toBe(0);
  });

  it('does not add a saved customer again when their IČO was typed with spaces', () => {
    const spaced = { ...saved, ico: '000 01 121' };
    const { customers, added } = mergeCustomers([spaced], [incoming('1', { customer: fromFile })]);
    expect(customers.map(({ ico }) => ico)).toEqual(['000 01 121']);
    expect(added).toBe(0);
  });

  it('fills in the address of a saved customer without any', () => {
    const bare = party({ name: 'Moje jméno pro ně', ico: '00001121', dic: 'CZ1' });
    expect(mergeCustomers([bare], [incoming('1', { customer: fromFile })]).customers).toEqual([
      { ...bare, street: 'Stará 1', city: 'Brno', zip: '602 00' },
    ]);
  });

  it('adds a new customer once, behind the saved ones, as the newest invoice names it', () => {
    const older = incoming('1', { issueDate: '2024-01-05', customer: party({ name: 'Nový', city: 'Olomouc' }) });
    const newer = incoming('2', { issueDate: '2025-01-05', customer: party({ name: 'NOVÝ', city: 'Zlín' }) });
    const { customers, added } = mergeCustomers([saved], [older, newer]);
    expect(customers.map(({ name, city }) => [name, city])).toEqual([
      ['Moje jméno pro ně', 'Praha'],
      ['NOVÝ', 'Zlín'],
    ]);
    expect(added).toBe(1);
  });

  it('never drops a saved customer at the limit of 5 000', () => {
    const full = Array.from({ length: 4_999 }, (_, i) => party({ name: `Uložený ${i}` }));
    const merged = mergeCustomers(full, [
      incoming('1', { customer: party({ name: 'První' }) }),
      incoming('2', { customer: party({ name: 'Druhý' }) }),
    ]);
    expect(merged.customers).toHaveLength(5_000);
    expect(merged.customers[4_998]?.name).toBe('Uložený 4998');
    expect([merged.added, merged.leftOut]).toEqual([1, 1]);
  });
});
