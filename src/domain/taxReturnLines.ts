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
 * The lines of a year's counted income; null for a year whose caps are not known. The expenses come from line 101 in
 * whole crowns, not from the exact income: the official form computes line 102 that way and rounds halves up, so it
 * would replace any other figure (checked in EPO with the form for 2025 on 2027-01-01: 101 Kč at 60 % gives 61 Kč).
 */
export function taxReturnLines({ counted, year }: IncomeSummary, rate: LumpSumRate): TaxReturnLines | null {
  const lump = lumpSum(counted.cents, rate, year);
  if (lump === null) return null;
  const crowns = roundHalfAway(BigInt(counted.cents), 100n);
  const income = Number(crowns);
  const expenses = Math.min(lump.capCents / 100, Number(roundHalfAway(crowns * BigInt(rate), 100n)));
  return { income, expenses, difference: income - expenses };
}
