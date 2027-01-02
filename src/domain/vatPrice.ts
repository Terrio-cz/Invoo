import type { VatRate, VatTreatment } from './invoice';
import { roundHalfAway } from './money';

/**
 * VAT held in an amount with VAT (§ 37 of Act 235/2004 Sb., the calculation "from above"), rounded half away from
 * zero. For an invoice the amount is the whole group of a rate, never one line.
 */
export function includedVatCents(grossCents: number, rate: VatRate): number {
  return Number(roundHalfAway(BigInt(grossCents) * BigInt(rate), BigInt(100 + rate)));
}

/** VAT added to a base, rounded half away from zero; for an invoice the base is the whole group of a rate. */
export function addedVatCents(baseCents: number, rate: VatRate): number {
  return Number(roundHalfAway(BigInt(baseCents) * BigInt(rate), 100n));
}

/** A price with VAT without it; the reverse charge has no VAT to take out. */
export function priceWithoutVatCents(cents: number, treatment: VatTreatment): number {
  return treatment === 'reverseCharge' ? cents : cents - includedVatCents(cents, treatment);
}

/** A price without VAT with it; under the reverse charge nothing is added. */
export function priceWithVatCents(cents: number, treatment: VatTreatment): number {
  return treatment === 'reverseCharge' ? cents : cents + addedVatCents(cents, treatment);
}
