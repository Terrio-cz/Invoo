import { describe, expect, it } from 'vitest';
import { parseCents } from '../domain/money';
import { dayShort, dayText, priceText } from './sayText';

describe('priceText', () => {
  it.each([
    [5, '0,05'],
    [95_050, '950,50'],
    [2_850_000, '28\u00a0500'],
    [123_456_789, '1\u00a0234\u00a0567,89'],
    [-50_000, '-500'],
  ])('writes %i cents so that the field reads the same amount back', (cents, text) => {
    expect(priceText(cents)).toBe(text);
    expect(parseCents(text)).toBe(cents);
  });

  it('writes nothing for zero', () => {
    expect(priceText(0)).toBe('');
  });
});

describe('dayText and dayShort', () => {
  it('writes the day of an ISO date in words and in digits', () => {
    expect(dayText('2027-01-03')).toBe('3. ledna');
    expect(dayText('2026-09-30')).toBe('30. září');
    expect(dayText('2026-12-01')).toBe('1. prosince');
    expect(dayShort('2027-01-03')).toBe('3. 1.');
  });

  it('writes nothing for a missing date', () => {
    expect(dayText('')).toBe('');
    expect(dayShort('')).toBe('');
  });
});
