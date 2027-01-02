import { roundHalfAway } from './money';

/** A discount is a positive figure; an item or invoice without one has no discount key at all. */
export type Discount =
  /** Hundredths of a percent, 1 to 10 000: 12,5 % is 1250. */
  { kind: 'percent'; basisPoints: number } | { kind: 'amount'; cents: number };

const WHOLE = 10_000n;

/** What the discount takes off `baseCents`; an amount still being typed never takes more than there is. */
export function discountCents(baseCents: number, discount: Discount): number {
  if (discount.kind === 'amount') return Math.min(discount.cents, Math.max(baseCents, 0));
  return Number(roundHalfAway(BigInt(baseCents) * BigInt(discount.basisPoints), WHOLE));
}

/** An amount above its base, so any amount on a zero or negative base; a percentage never is. */
export function isDiscountTooHigh(baseCents: number, discount: Discount): boolean {
  return discount.kind === 'amount' && discount.cents > baseCents;
}

/**
 * Every part's weight / denominator, rounded so that the shares add up to `whole`, which is the rounded share of their
 * sum: each one is rounded down and the missing haléře go to the largest remainders, on a tie to the earlier part.
 */
export function splitInProportion(parts: number[], weight: bigint, denominator: bigint, whole: number): number[] {
  const shares = parts.map((part) => {
    const exact = BigInt(part) * weight;
    // `%` keeps the sign of the dividend; this remainder is never negative, so the share is rounded down.
    const remainder = ((exact % denominator) + denominator) % denominator;
    return { cents: Number((exact - remainder) / denominator), remainder };
  });
  const missing = whole - shares.reduce((total, share) => total + share.cents, 0);
  const byRemainder = [...shares].sort((a, b) =>
    a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1,
  );
  for (const share of byRemainder.slice(0, missing)) share.cents += 1;
  return shares.map((share) => share.cents);
}

/** The discount of the sum of `bases` split between them in proportion; the shares add up to discountCents. */
export function splitDiscount(bases: number[], discount: Discount): number[] {
  const sum = bases.reduce((total, base) => total + base, 0);
  const whole = discountCents(sum, discount);
  if (discount.kind === 'amount' && whole === 0) return bases.map(() => 0);
  // A percentage weighs by itself, not by whole / sum: bases that cancel out to zero are still each discounted.
  const [weight, denominator] =
    discount.kind === 'percent' ? [BigInt(discount.basisPoints), WHOLE] : [BigInt(whole), BigInt(sum)];
  return splitInProportion(bases, weight, denominator, whole);
}
