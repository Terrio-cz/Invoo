import { describe, expect, it } from 'vitest';
import { discountCents, type Discount } from './discount';

const percent = (basisPoints: number): Discount => ({ kind: 'percent', basisPoints });
const amount = (cents: number): Discount => ({ kind: 'amount', cents });

describe('discountCents', () => {
  it.each<[number, string, number, Discount]>([
    [5, '10 %', 4, percent(1_000)],
    [15, '10 %', 13, percent(1_000)],
    [-5, '10 %', -4, percent(1_000)],
    [333, '10 %', 300, percent(1_000)],
    [1_000, '12,5 %', 875, percent(1_250)],
    [5_000, '0,01 %', 4_999, percent(1)],
    [1, '50 %', 0, percent(5_000)],
    [333, '100 %', 0, percent(10_000)],
    [100, '1 Kč', 0, amount(100)],
    [100, '1,01 Kč', 0, amount(101)],
    [-100, '0,50 Kč', -100, amount(50)],
  ])('leaves of %i haléřů less %s, rounded half away from zero, %i', (base, _label, net, discount) => {
    expect(base - discountCents(base, discount)).toBe(net);
  });
});
