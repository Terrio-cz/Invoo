import { describe, expect, it } from 'vitest';
import { parseDiscountAmount, parseDiscountPercent, percentToInput } from './discountInput';

describe('discount inputs', () => {
  it.each([
    ['12,5', 1_250],
    ['100', 10_000],
    ['', 0],
  ])('read "%s" as a percentage of %i basis points', (text, basisPoints) => {
    expect(parseDiscountPercent(text)).toBe(basisPoints);
  });

  it.each(['100,01', '-5', '1,234', 'abc'])('refuse "%s" as a percentage', (text) => {
    expect(parseDiscountPercent(text)).toBeNull();
  });

  it.each([
    ['150', 15_000],
    ['10 000 000 000', 1_000_000_000_000],
    ['', 0],
  ])('read "%s" Kč as %i haléřů', (text, cents) => {
    expect(parseDiscountAmount(text)).toBe(cents);
  });

  it.each(['10 000 000 000,01', '-5', '1,234', 'abc'])('refuse "%s" as an amount', (text) => {
    expect(parseDiscountAmount(text)).toBeNull();
  });

  it.each([
    [1_250, '12,5'],
    [1_205, '12,05'],
    [1_000, '10'],
  ])('show %i basis points as "%s"', (basisPoints, text) => {
    expect(percentToInput(basisPoints)).toBe(text);
  });
});
