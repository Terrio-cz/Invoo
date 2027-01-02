import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureDiscounted, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { incomeOf, referenceReturn, schemaErrors } from '../test/taxReturnCheck';
import { incomeSummary, type IncomeSummary } from './incomeSummary';
import type { Invoice } from './invoice';
import { TAX_OFFICES, type TaxOfficeCode } from './taxOffice';
import { settleCredits } from './creditBalance';
import { taxReturn } from './taxReturn';
import { taxReturnLines } from './taxReturnLines';

function officeOf(region: string): TaxOfficeCode {
  const office = TAX_OFFICES.find((entry) => entry.region === region);
  if (!office) throw new Error(`No tax office for ${region}`);
  return office.code;
}

const BRNO = officeOf('Jihomoravský kraj');

function paid(id: string, paidAt: string | null, overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ id, number: id, paid: true, paidAt, ...overrides });
}

/** A credit note of part of `original`, its money returned on `returnedOn`. */
function refunded(original: Invoice, cents: number, returnedOn: string | null): Invoice {
  return fixtureCredit(original, {
    items: [fixtureItem('Vrácení', '1', cents)],
    paid: returnedOn !== null,
    paidAt: returnedOn,
  });
}

const OWN = '00001121';

/** 8 000,00 issued and unpaid, lowered by 2 000,00, and only then paid: stored as marking the invoice paid does. */
function loweredThenPaid(): Invoice[] {
  const original = fixtureInvoice({ id: 'lowered', number: 'lowered' });
  const credit = refunded(original, 200_000, null);
  const invoices = [{ ...original, paid: true, paidAt: '2025-04-01' }, credit];
  return settleCredits({ invoices }, original.id).invoices;
}

/** 8 000,00 at 21 % less 15 % and the rest of fixtureDiscounted: 6 345,00 without VAT; 1 000,00 of it returned. */
function payerPartly(): Invoice[] {
  const original = fixtureDiscounted({ id: 'payer', number: 'payer', paid: true, paidAt: '2025-02-01' });
  const credit = fixtureCredit(original, {
    items: [fixtureItem('Sleva', '1', 100_000, 21)],
    discount: undefined,
    paid: true,
    paidAt: '2025-03-01',
  });
  return [original, credit];
}

const inJune = paid('june', '2025-06-01');
const lastYear = paid('last year', '2024-11-01', { issueDate: '2024-10-01' });
const returnedNextYear = [lastYear, refunded(lastYear, 200_000, '2025-01-10')];

/** 8 000,00 + 6 345,00 without VAT - 2 000,00 = 12 345,00 counted in 2025; the other three are not. */
function income2025(): IncomeSummary {
  const { supplier } = fixtureInvoice();
  const firstDay = paid('first day', '2025-01-01', { issueDate: '2024-12-20' });
  const invoices = [
    firstDay,
    fixtureDiscounted({ id: 'payer', number: 'payer', paid: true, paidAt: '2025-12-31' }),
    refunded(firstDay, 200_000, '2025-05-05'),
    paid('next year', '2026-01-02', { issueDate: '2025-12-20' }),
    paid('undated', null),
    paid('another IČO', '2025-03-01', { supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } } }),
  ];
  return incomeSummary(invoices, OWN, 2025);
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
});

describe('taxReturn with credit notes', () => {
  it.each<[string, Invoice[], number, number, [number, number, number]]>([
    // 6 345,00 - 1 000,00 = 5 345,00; 60 % is 3 207.
    ['a payer returns part: its base without VAT is taken off', payerPartly(), 2025, 534_500, [5345, 3207, 2138]],
    // 8 000,00 - 8 000,00 + 8 000,00.
    [
      'a whole invoice returned in the same year leaves the rest',
      [
        inJune,
        paid('gone', '2025-02-01'),
        fixtureCredit(paid('gone', '2025-02-01'), { paid: true, paidAt: '2025-03-01' }),
      ],
      2025,
      800_000,
      [8000, 4800, 3200],
    ],
    ['money returned next year does not lower this one', returnedNextYear, 2024, 800_000, [8000, 4800, 3200]],
    // 8 000,00 - 2 000,00.
    ['money returned next year lowers that one', [...returnedNextYear, inJune], 2025, 600_000, [6000, 3600, 2400]],
    [
      'money not yet returned changes nothing',
      [inJune, refunded(inJune, 200_000, null)],
      2025,
      800_000,
      [8000, 4800, 3200],
    ],
    ['a lowered payment counts on the day of its invoice', loweredThenPaid(), 2025, 600_000, [6000, 3600, 2400]],
  ])('%s', (_, invoices, year, cents, [income, expenses, difference]) => {
    const summary = incomeSummary(invoices, OWN, year);
    expect(summary.counted.cents).toBe(cents);
    const lines = { income, expenses, difference };
    expect(taxReturnLines(summary, 60)).toEqual(lines);
    expect(taxReturn(summary, 60, BRNO)).toMatchObject({ ok: true, lines });
  });

  it('refuses a year that holds only a credit note', () => {
    const summary = incomeSummary(returnedNextYear, OWN, 2025);
    expect(summary.counted.cents).toBe(-200_000);
    expect(taxReturn(summary, 60, BRNO)).toEqual({
      ok: false,
      problem:
        'Započtené příjmy za rok 2025 vycházejí po zaokrouhlení na celé koruny nula nebo méně. Takový rok vyplň v přiznání ručně.',
    });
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
