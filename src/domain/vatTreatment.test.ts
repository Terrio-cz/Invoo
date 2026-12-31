import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem as item } from '../test/invoiceFixture';
import type { InvoiceItem, VatTreatment } from './invoice';
import { parseVatTreatment, raisesFilledRate, usesReverseCharge, vatLabel } from './vatTreatment';

describe('vatLabel', () => {
  it.each<[VatTreatment, string]>([
    [21, '21 %'],
    [0, '0 %'],
    ['reverseCharge', 'PDP'],
  ])('names %s as %s', (treatment, label) => {
    expect(vatLabel(treatment)).toBe(label);
  });
});

describe('parseVatTreatment', () => {
  it.each<[string, VatTreatment | null]>([
    ['21', 21],
    ['0', 0],
    ['reverseCharge', 'reverseCharge'],
    ['', null],
    ['15', null],
    ['x', null],
  ])('reads %j as %s', (value, treatment) => {
    expect(parseVatTreatment(value)).toBe(treatment);
  });
});

describe('usesReverseCharge', () => {
  const work = item('Montáž', '1', 10_000, 'reverseCharge');
  const supplier = (vatPayer: boolean) => ({ ...fixtureInvoice().supplier, vatPayer });

  it.each<[string, boolean, InvoiceItem[], boolean]>([
    ['a payer with a marked item', true, [item('Vývoj', '1', 100, 21), work], true],
    [
      'a payer whose only marked row is empty',
      true,
      [item('Vývoj', '1', 100, 21), item('', '1', 0, 'reverseCharge')],
      false,
    ],
    ['a non-payer with a marked item', false, [work], false],
  ])('answers for %s', (_case, vatPayer, items, expected) => {
    expect(usesReverseCharge({ items, supplier: supplier(vatPayer) })).toBe(expected);
  });
});

describe('raisesFilledRate', () => {
  it('finds nothing to tell about in a blank row', () => {
    expect(raisesFilledRate([item('', '1', 0, 0)], false, true)).toBe(false);
  });
});
