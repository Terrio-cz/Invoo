import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import type { Invoice } from './invoice';
import { isdocRemarks } from './isdocRemarks';

/** An invoice with a 0 % row; the migration numbers its rows, a row confirmed in the editor has a random id. */
function zeroInvoice(vatPayer: boolean, rowId: string, overrides: Partial<Invoice> = {}): Invoice {
  const { supplier } = fixtureInvoice();
  const items = [fixtureItem('Vývoj', '1', 100_000, 0, rowId)];
  return fixtureInvoice({ supplier: { ...supplier, vatPayer }, items, ...overrides });
}

const CHECK_ZERO = {
  message: 'Sazbu 0 % u některé položky ještě nikdo nepotvrdil. Ověř ji ve faktuře, fakturu ulož a stáhni ISDOC znovu.',
  fixInInvoice: true,
};
const NO_PAYMENT = {
  message: 'V souboru nejsou údaje k platbě kvůli způsobu úhrady na faktuře. Ten je jen v poznámce.',
  fixInInvoice: false,
};

describe('isdocRemarks', () => {
  it.each([
    ['asks a VAT payer to check a migrated 0 %', zeroInvoice(true, '1'), [CHECK_ZERO]],
    ['does not ask about a 0 % confirmed in the editor', zeroInvoice(true, 'a1b2c3d4'), []],
    ['does not ask a non-payer', zeroInvoice(false, '1'), []],
    [
      'says both what to check and what is left out',
      zeroInvoice(true, '1', { paymentMethod: 'Hotově' }),
      [CHECK_ZERO, NO_PAYMENT],
    ],
  ])('%s', (_case, invoice, remarks) => {
    expect(isdocRemarks(invoice)).toEqual(remarks);
  });
});
