import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { emptyParty, type Party } from './invoice';
import { saveInvoice } from './records';
import { isSavedAs, leftBehind, takenOver } from './savedCustomer';

const party = (name: string, street: string, ico: string): Party => ({ ...emptyParty(), name, street, ico });
const ZRNKO = party('Zrnko a Pára s.r.o.', 'Kávová 3', '90000005');
const KOLO = party('Kolo pro Evu s.r.o.', 'Řetězová 8', '90001010');
const SAVED = [ZRNKO, KOLO];

describe('takenOver', () => {
  it('gives the only saved customer of the name to a name with no details', () => {
    expect(takenOver(party('zrnko a pára s.r.o.', '', ''), SAVED)).toBe(ZRNKO);
  });

  it('replaces the details of another saved customer', () => {
    expect(takenOver({ ...ZRNKO, name: KOLO.name }, SAVED)).toBe(KOLO);
  });

  it('never overwrites details typed by hand', () => {
    expect(takenOver(party(KOLO.name, 'Jiná 1', ''), SAVED)).toBeNull();
  });

  it('takes nothing when two saved customers have the name', () => {
    expect(takenOver(party(ZRNKO.name, '', ''), [...SAVED, { ...ZRNKO, ico: '00001121' }])).toBeNull();
  });
});

describe('isSavedAs', () => {
  it('is false for the name alone', () => {
    expect(isSavedAs(party(ZRNKO.name, '', ''), ZRNKO)).toBe(false);
    expect(isSavedAs(ZRNKO, ZRNKO)).toBe(true);
  });
});

describe('leftBehind', () => {
  it('names the saved customer whose details stand under a name nobody has', () => {
    expect(leftBehind({ ...ZRNKO, name: 'Zrnko a syn' }, SAVED)).toBe(ZRNKO);
  });

  it.each([
    ['the name is a saved one', { ...ZRNKO, name: KOLO.name }],
    ['a detail was changed by hand', { ...ZRNKO, name: 'Zrnko a syn', street: 'Jiná 1' }],
    ['there are no details', party('Zrnko a syn', '', '')],
  ])('says nothing when %s', (_when, current) => {
    expect(leftBehind(current, [...SAVED, party('Bez údajů', '', '')])).toBeNull();
  });
});

describe('a picked customer typed over with another saved name', () => {
  it('keeps both saved customers with their own details after the save', () => {
    const over = { ...ZRNKO, name: KOLO.name };
    const taken = takenOver(over, SAVED)!;
    const customer = { ...taken, name: over.name };
    const invoice = fixtureInvoice({ customer, items: [fixtureItem('Web', '1', 100)] });
    const saved = saveInvoice({ invoices: [], customers: SAVED, items: [] }, invoice, '2026-09-02T10:00:00Z', true);
    expect(saved.customers).toEqual([KOLO, ZRNKO]);
  });
});
