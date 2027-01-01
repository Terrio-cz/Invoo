import { describe, expect, it } from 'vitest';
import { fixtureDiscounted, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { incomeOf, referenceReturn, schemaErrors } from '../test/taxReturnCheck';
import { incomeSummary, type IncomeSummary } from './incomeSummary';
import type { Invoice } from './invoice';
import { TAX_OFFICES, type TaxOfficeCode } from './taxOffice';
import { taxReturn } from './taxReturn';

function officeOf(region: string): TaxOfficeCode {
  const office = TAX_OFFICES.find((entry) => entry.region === region);
  if (!office) throw new Error(`No tax office for ${region}`);
  return office.code;
}

const BRNO = officeOf('Jihomoravský kraj');

function paid(id: string, paidAt: string | null, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ id, number: id, paid: true, paidAt, ...overrides });
}

/** 8 000,00 + 6 345,00 without VAT - 2 000,00 = 12 345,00 counted in 2025; the other three are not. */
function income2025(): IncomeSummary {
  const { supplier } = fixtureInvoice();
  const invoices = [
    paid('first day', '2025-01-01', { issueDate: '2024-12-20' }),
    fixtureDiscounted({ id: 'payer', number: 'payer', paid: true, paidAt: '2025-12-31' }),
    paid('credit', '2025-05-05', { items: [fixtureItem('Vrácená platba', '1', -200_000)] }),
    paid('next year', '2026-01-02', { issueDate: '2025-12-20' }),
    paid('undated', null),
    paid('another IČO', '2025-03-01', { supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } } }),
  ];
  return incomeSummary(invoices, '00001121', 2025);
}

describe('taxReturn', () => {
  it('writes the income of the summary into the return', () => {
    expect(taxReturn(income2025(), 60, BRNO)).toEqual({
      ok: true,
      xml: referenceReturn('priznani-2025.xml'),
      fileName: 'invoo-priznani-2025.xml',
      lines: { income: 12_345, expenses: 7_407, difference: 4_938 },
    });
  });

  it('writes the capped expenses into the lines and the table of annex 1', () => {
    expect(taxReturn(incomeOf(2024, 200_000_200), 30, officeOf('Hlavní město Praha'))).toMatchObject({
      xml: referenceReturn('priznani-2024-strop.xml'),
    });
  });

  it('gives no file for a refused year', () => {
    expect(taxReturn(incomeOf(2023, 100_000), 60, BRNO)).toEqual({
      ok: false,
      problem: 'Soubor pro přiznání umíme jen za roky 2024 a 2025.',
    });
  });

  it('keeps the supplier and the customer out of the file and its name', () => {
    expect(JSON.stringify(taxReturn(income2025(), 60, BRNO))).not.toMatch(/00001121|Ukázka|Vymyšlená|Odběratel/);
  });
});

describe('the schema of the tests', () => {
  it.each(['priznani-2025.xml', 'priznani-2024-strop.xml'] as const)('accepts %s', async (name) => {
    expect(await schemaErrors(referenceReturn(name))).toEqual([]);
  });

  it.each([
    ['a return without the tax office', ' c_ufo_cil="461"', '', 'c_ufo_cil'],
    ['a return with the person', '<VetaO', '<VetaP jmeno="Jan"/><VetaO', 'VetaP'],
  ])('rejects %s', async (_, part, replacement, named) => {
    const xml = referenceReturn('priznani-2025.xml').replace(part, replacement);
    expect((await schemaErrors(xml)).join('\n')).toContain(named);
  });
});
