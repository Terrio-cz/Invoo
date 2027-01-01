import type { IncomeSummary } from './incomeSummary';
import { lumpSum, type LumpSumRate } from './lumpSum';
import { roundHalfAway } from './money';

/** Whole crowns, as the return takes them. */
export interface TaxReturnLines {
  /** Line 101. */
  income: number;
  /** Line 102. */
  expenses: number;
  /** Line 104; also 113 and 37 while lines 105 to 112 are empty. */
  difference: number;
}

/**
 * The lines of a year's counted income; null for a year whose caps are not known. The official instructions to annex 1
 * (pokyny_p1_2025.pdf, see lumpSum.ts) forbid rounding in steps, so the expenses come from the exact income, neither
 * from the lump sum in haléře nor from line 101: 60 % of 100,83 Kč is 60 Kč, in steps it would be 61. They state no
 * direction; halves go up as everywhere in Invoo.
 */
export function taxReturnLines({ counted, year }: IncomeSummary, rate: LumpSumRate): TaxReturnLines | null {
  const lump = lumpSum(counted.cents, rate, year);
  if (lump === null) return null;
  const cents = BigInt(counted.cents);
  const income = Number(roundHalfAway(cents, 100n));
  const expenses = lump.capped ? lump.capCents / 100 : Number(roundHalfAway(cents * BigInt(rate), 10_000n));
  return { income, expenses, difference: income - expenses };
}
