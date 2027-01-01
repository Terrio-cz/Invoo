import { describe, expect, it } from 'vitest';
import { emptyParty, type Party } from './invoice';
import { mergeParties } from './partyMerge';

const party = (overrides: Partial<Party>): Party => ({ ...emptyParty(), ...overrides });

describe('mergeParties', () => {
  const fromFile = party({
    name: 'Ukázka s.r.o.',
    street: 'Stará 1',
    city: 'Brno',
    zip: '602 00',
    ico: '00001121',
    dic: 'CZ00001121',
  });

  it('keeps every saved detail and the blanks of a partly filled address', () => {
    const saved = party({ name: 'Moje jméno', city: 'Praha', ico: '00001121', dic: 'CZ90000005' });
    const merge = mergeParties([saved], [fromFile]);
    expect(merge.customers).toEqual([saved]);
    expect(merge.unchanged).toEqual([saved]);
  });

  it('fills in a blank DIČ and a wholly blank address', () => {
    const saved = party({ name: 'Moje jméno', ico: '00001121' });
    const filled = { ...fromFile, name: 'Moje jméno' };
    const merge = mergeParties([saved], [fromFile]);
    expect(merge.customers).toEqual([filled]);
    expect(merge.completed).toEqual([filled]);
    expect(merge.added).toEqual([]);
  });

  it('leaves a customer as saved when there is nothing to fill in', () => {
    const saved = party({ name: 'Ukázka s.r.o.', street: ' ', dic: ' ' });
    const merge = mergeParties([saved], [party({ name: 'Ukázka s.r.o.' })]);
    expect(merge.customers).toEqual([saved]);
    expect(merge.completed).toEqual([]);
  });

  it('matches a saved IČO written with spaces', () => {
    const saved = { ...fromFile, ico: '000 01 121' };
    expect(mergeParties([saved], [fromFile]).customers).toEqual([saved]);
  });

  it('takes the first of two rows with one IČO', () => {
    const second = { ...fromFile, name: 'Ukázka podruhé', city: 'Zlín' };
    const merge = mergeParties([], [fromFile, second]);
    expect(merge.customers).toEqual([fromFile]);
    expect(merge.repeated).toEqual([second]);
  });

  it('fills place 5 000 and leaves out the next customer', () => {
    const saved = Array.from({ length: 4_999 }, (_, i) => party({ name: `Uložený ${i}` }));
    const merge = mergeParties(saved, [party({ name: 'První' }), party({ name: 'Druhý' })]);
    expect(merge.customers).toHaveLength(5_000);
    expect(merge.added).toEqual([party({ name: 'První' })]);
    expect(merge.leftOut).toEqual([party({ name: 'Druhý' })]);
  });

  it('still fills in a saved customer when the list is full', () => {
    const saved = Array.from({ length: 5_000 }, (_, i) => party({ name: `Uložený ${i}` }));
    const merge = mergeParties(saved, [party({ name: 'Uložený 7', dic: 'CZ90000005' })]);
    expect(merge.customers[7]?.dic).toBe('CZ90000005');
  });
});
