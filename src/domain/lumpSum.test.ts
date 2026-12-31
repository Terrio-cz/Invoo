import { describe, expect, it } from 'vitest';
import { lumpSum, type LumpSumRate } from './lumpSum';

describe('lumpSum', () => {
  it.each<[LumpSumRate, number]>([
    [80, 160_000_000],
    [60, 120_000_000],
    [40, 80_000_000],
    [30, 60_000_000],
  ])('reaches the %i %% cap at an income of 2 000 000 Kč without being capped', (rate, cap) => {
    expect(lumpSum(200_000_000, rate, 2026)).toMatchObject({ cents: cap, capped: false });
  });

  it.each<[LumpSumRate, number]>([
    [80, 160_000_000],
    [60, 120_000_000],
    [40, 80_000_000],
    [30, 60_000_000],
  ])('holds the %i %% expenses at the cap for an income above 2 000 000 Kč', (rate, cap) => {
    expect(lumpSum(200_000_100, rate, 2026)).toMatchObject({ cents: cap, capped: true });
  });

  it('rounds half a haléř up', () => {
    expect(lumpSum(10_005, 30, 2026)).toMatchObject({ cents: 3_002, taxBaseCents: 7_003 });
  });

  it.each([2022, 2028])('gives nothing for %i, whose caps are not verified', (year) => {
    expect(lumpSum(100_000, 60, year)).toBeNull();
  });

  it.each([2023, 2027])('knows the caps of %i', (year) => {
    expect(lumpSum(100_000, 60, year)?.cents).toBe(60_000);
  });

  it.each([0, -600_000])('takes no expenses from an income of %i haléře', (income) => {
    expect(lumpSum(income, 60, 2026)).toMatchObject({ cents: 0, taxBaseCents: income });
  });
});
