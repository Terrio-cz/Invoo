import { describe, expect, it } from 'vitest';
import { fixtureCredit, fixtureInvoice } from '../test/invoiceFixture';
import { asksAboutSales, canStillOptOut, salesRecordsApply } from './salesRecords';

const paid = fixtureInvoice({ paid: true, paidAt: '2026-12-20' });

describe('sales records', () => {
  it.each([
    ['2026-12-31', false],
    ['2027-01-01', true],
  ])('on %s the duty applies: %s', (today, applies) => {
    expect(salesRecordsApply(today)).toBe(applies);
  });

  it.each([
    ['2027-01-11', true],
    ['2027-01-12', false],
  ])('on %s EET OFF can still be chosen: %s', (today, can) => {
    expect(canStillOptOut(today)).toBe(can);
  });

  it.each([
    ['no invoice', [], '2027-01-05', false],
    ['an unpaid invoice', [fixtureInvoice()], '2027-01-05', false],
    ['only a paid credit note', [{ ...fixtureCredit(fixtureInvoice()), paid: true }], '2027-01-05', false],
    ['a paid invoice before the act applies', [paid], '2026-12-31', false],
    ['a paid invoice among unpaid ones', [fixtureInvoice(), paid], '2027-01-05', true],
  ])('with %s on the day the question is due or not', (_case, invoices, today, due) => {
    expect(asksAboutSales(invoices, today)).toBe(due);
  });
});
