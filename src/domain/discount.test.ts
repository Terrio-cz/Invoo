import { describe, expect, it } from 'vitest';
import { discountCents, type Discount } from './discount';

const percent = (basisPoints: number): Discount => ({ kind: 'percent', basisPoints });
const amount = (cents: number): Discount => ({ kind: 'amount', cents });

describe('discountCents', () => {
  it.each<[number, string, Discount, number]>([
    [5, '10 %', percent(1_000), 4],
    [15, '10 %', percent(1_000), 13],
    [-5, '10 %', percent(1_000), -4],
    [333, '10 %', percent(1_000), 300],
    [1_000, '12,5 %', percent(1_250), 875],
    [5_000, '0,01 %', percent(1), 4_999],
    [1, '50 %', percent(5_000), 0],
    [333, '100 %', percent(10_000), 0],
    [100, '1 Kč', amount(100), 0],
    [100, '1,01 Kč', amount(101), 0],
    [-100, '0,50 Kč', amount(50), -100],
  ])('off %i haléřů less %s rounds half away from zero and leaves the rest', (base, _label, discount, net) => {
    expect(base - discountCents(base, discount)).toBe(net);
  });
});
