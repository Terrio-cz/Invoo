import { describe, expect, it } from 'vitest';
import { incomeOf } from '../test/taxReturnCheck';
import type { LumpSumRate } from './lumpSum';
import { taxReturnLines } from './taxReturnLines';

describe('taxReturnLines', () => {
  it.each<[string, number, LumpSumRate, number, number, number]>([
    // The first four are what the EPO form for 2025 computed on 2027-01-01.
    ['takes the expenses from the income in whole crowns', 10_083, 60, 101, 61, 40],
    ['rounds expenses of 61,20 down', 10_200, 60, 102, 61, 41],
    ['rounds expenses of 31,50 up', 10_500, 30, 105, 32, 73],
    ['rounds expenses of 31,20 down', 10_400, 30, 104, 31, 73],
    ['rounds half a crown of income up', 250, 60, 3, 2, 1],
    ['holds the 80 % expenses at the cap', 200_000_200, 80, 2_000_002, 1_600_000, 400_002],
    ['holds the 60 % expenses at the cap', 200_000_200, 60, 2_000_002, 1_200_000, 800_002],
    ['holds the 40 % expenses at the cap', 200_000_200, 40, 2_000_002, 800_000, 1_200_002],
    ['holds the 30 % expenses at the cap', 200_000_200, 30, 2_000_002, 600_000, 1_400_002],
  ])('%s', (_, cents, rate, income, expenses, difference) => {
    expect(taxReturnLines(incomeOf(2025, cents), rate)).toEqual({ income, expenses, difference });
  });
});
