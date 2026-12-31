import { roundHalfAway } from './money';

export const LUMP_SUM_RATES = [80, 60, 40, 30] as const;
export type LumpSumRate = (typeof LUMP_SUM_RATES)[number];

const VERIFIED_CAPS: Record<LumpSumRate, number> = {
  80: 160_000_000,
  60: 120_000_000,
  40: 80_000_000,
  30: 60_000_000,
};

/**
 * Caps in haléře, § 7(7) of Act 586/1992 Sb., checked 2026-12-31. 2023 to 2025 from the official instructions to
 * annex 1 of the return (https://adisspr.mfcr.cz/dpr/adis/idpr_pub/dpf/dp6/doc/pokyny_p1_2023.pdf,
 * …/dpf/dp7/doc/pokyny_p1_2024.pdf, …/dpf/dp7/doc/pokyny_p1_2025.pdf), 2026 and 2027 from the statute versions
 * (https://www.zakonyprolidi.cz/cs/1992-586/zneni-20260801, …/zneni-20270101). Other years are not verified.
 */
const CAPS: Partial<Record<number, Record<LumpSumRate, number>>> = {
  2023: VERIFIED_CAPS,
  2024: VERIFIED_CAPS,
  2025: VERIFIED_CAPS,
  2026: VERIFIED_CAPS,
  2027: VERIFIED_CAPS,
};

export interface LumpSum {
  capCents: number;
  cents: number;
  capped: boolean;
  /** Income less the lump sum, not rounded. */
  taxBaseCents: number;
}

/** The lump-sum expenses of a year's income; null for a year whose caps are not known. */
export function lumpSum(incomeCents: number, rate: LumpSumRate, year: number): LumpSum | null {
  const capCents = CAPS[year]?.[rate];
  if (capCents === undefined) return null;
  const uncapped = Number(roundHalfAway(BigInt(Math.max(0, incomeCents)) * BigInt(rate), 100n));
  const cents = Math.min(capCents, uncapped);
  return { capCents, cents, capped: uncapped > capCents, taxBaseCents: incomeCents - cents };
}
