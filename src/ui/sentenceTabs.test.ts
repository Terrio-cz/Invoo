import { describe, expect, it } from 'vitest';
import { anchorOf, blankOf, tabTarget } from './sentenceTabs';

describe('blankOf', () => {
  it.each([
    ['c-dic', 'customer'],
    ['f-due', 'due'],
    ['say-due', 'due'],
    ['i-discount-a-1', 'item:a-1'],
    ['f-note', null],
  ])('puts the field %s in the place %s', (id, place) => {
    expect(blankOf(id)).toBe(place);
  });
});

describe('anchorOf', () => {
  it('ties the tray of an item to its name, the last of its two fields', () => {
    expect(anchorOf('item:a-1')).toBe('i-desc-a-1');
    expect(anchorOf('done')).toBeNull();
  });
});

describe('tabTarget', () => {
  const name = { id: 'c-name' };
  const price = { id: 'i-price-a' };
  const sentence = [name, price];
  const ico = { id: 'c-ico' };
  const city = { id: 'c-city' };
  const tray = [ico, city];

  it('leaves Tab to the browser where the tray belongs to no field', () => {
    expect(tabTarget(null, city, tray, sentence, false)).toBeUndefined();
  });

  it.each([
    ['from the field into its tray', name, false, ico],
    ['from the tray back to its field', ico, true, name],
    ['from the end of the tray on in the sentence', city, false, price],
    ['nowhere of its own in the middle', ico, false, undefined],
  ])('leads %s', (_way, from, back, to) => {
    expect(tabTarget('c-name', from, tray, sentence, back)).toBe(to);
  });
});
