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

  describe('a customer whose IČO fails its check', () => {
    const alfa = party({ name: 'Alfa', ico: '90000005' });
    const mistyped = party({ name: 'ALFA', city: 'Brno', ico: '12345678' });

    it('is the saved customer of its name with a valid IČO, which keeps it', () => {
      const merge = mergeParties([alfa], [mistyped]);
      expect(merge.customers).toEqual([{ ...alfa, city: 'Brno' }]);
      expect(merge.added).toEqual([]);
    });

    it('is a customer of its own when two saved ones of its name have a valid IČO', () => {
      const other = party({ name: 'Alfa', ico: '90000013' });
      expect(mergeParties([alfa, other], [mistyped]).added).toEqual([mistyped]);
    });

    it('is not the saved customer with the same IČO under another name', () => {
      const saved = party({ name: 'Beta', ico: '12345678' });
      expect(mergeParties([saved], [mistyped]).customers).toEqual([saved, mistyped]);
    });

    it.each([
      ['before', [mistyped, alfa]],
      ['behind', [alfa, mistyped]],
    ])('gives way to the row of its name with a valid IČO %s it', (_, rows) => {
      const merge = mergeParties([], rows);
      expect(merge.customers).toEqual([alfa]);
      expect(merge.repeated).toEqual([mistyped]);
    });

    it('is one customer with a second row of its name and another such IČO', () => {
      const second = party({ name: 'Alfa', ico: '87654321' });
      const merge = mergeParties([], [mistyped, second]);
      expect(merge.customers).toEqual([mistyped]);
      expect(merge.repeated).toEqual([second]);
    });
  });

  it('adds a customer with a blank IČO next to the saved one of its name with a valid IČO', () => {
    const saved = party({ name: 'Alfa', ico: '90000005' });
    const person = party({ name: 'Alfa' });
    expect(mergeParties([saved], [person]).customers).toEqual([saved, person]);
  });

  it('keeps both customers older data holds under one name, each with an IČO that fails its check', () => {
    const saved = [party({ name: 'Alfa', ico: '12345678' }), party({ name: 'Alfa', ico: '87654321' })];
    const merge = mergeParties(saved, [party({ name: 'Alfa', ico: '87654321' })]);
    expect(merge.customers).toEqual(saved);
    expect(merge.added).toEqual([]);
  });
});
