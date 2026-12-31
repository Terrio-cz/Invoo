import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem, fixtureReverseCharge } from '../test/invoiceFixture';
import { emptyParty, type Invoice } from './invoice';
import { isdocProblem } from './isdocProblem';

const { supplier, customer } = fixtureInvoice();

describe('isdocProblem', () => {
  it.each<[string, Invoice, string, string]>([
    [
      'a non-payer without a street',
      fixtureInvoice({ supplier: { ...supplier, party: { ...supplier.party, street: '' } } }),
      'Faktuře chybí tvoje údaje: ulice. ' + 'Doplň je v Nastavení, potom fakturu otevři přes Upravit a ulož.',
      'settings',
    ],
    [
      'a non-payer with no details at all',
      fixtureInvoice({ supplier: { ...supplier, party: emptyParty() } }),
      'Faktuře chybí tvoje údaje: název, ulice, město, IČO. ' +
        'Doplň je v Nastavení, potom fakturu otevři přes Upravit a ulož.',
      'settings',
    ],
    [
      'a VAT payer without a DIČ',
      fixtureInvoice({ supplier: { ...supplier, vatPayer: true } }),
      'Faktuře chybí tvoje údaje: DIČ. ' + 'Doplň je v Nastavení, potom fakturu otevři přes Upravit a ulož.',
      'settings',
    ],
    [
      'a migrated invoice without a due date',
      fixtureInvoice({ dueDate: '' }),
      'Zadej platné datum splatnosti. Pak zkus ISDOC stáhnout znovu.',
      'invoice',
    ],
    [
      'an invoice without a number',
      fixtureInvoice({ number: ' ' }),
      'Doplň číslo faktury. Pak zkus ISDOC stáhnout znovu.',
      'invoice',
    ],
    [
      'the reverse charge without the DIČ of the customer',
      fixtureReverseCharge({ customer }),
      'Doplň české DIČ odběratele (CZ a 8 až 10 číslic). Bez něj nejde použít přenesená daňová povinnost. ' +
        'Pak zkus ISDOC stáhnout znovu.',
      'invoice',
    ],
    [
      'a zero total',
      fixtureInvoice({ items: [fixtureItem('Vzorek', '1', 0)] }),
      'ISDOC jde vytvořit jen pro fakturu s kladnou částkou.',
      'invoice',
    ],
  ])('says what is missing on %s', (_case, invoice, message, fixIn) => {
    expect(isdocProblem(invoice)).toEqual({ message, fixIn });
  });

  it('has nothing against an invoice without an account and customer details', () => {
    const bare = { ...customer, street: '', city: '', zip: '' };
    expect(isdocProblem(fixtureInvoice({ supplier: { ...supplier, bankAccount: '' }, customer: bare }))).toBeNull();
  });
});
