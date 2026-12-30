import type { Discount } from './discount';
import { LIMITS } from './limits';
import { centsToInput, formatCzk, parseCents } from './money';

const NBSP = String.fromCharCode(0xa0);

function parseWithin(text: string, max: number): number | null {
  if (text.trim() === '') return 0;
  const hundredths = parseCents(text);
  return hundredths !== null && hundredths >= 0 && hundredths <= max ? hundredths : null;
}

/** "12,5" → 1250 basis points, 0 to 100 % with at most 2 decimals; an empty text is 0, anything else null. */
export function parseDiscountPercent(text: string): number | null {
  return parseWithin(text, 10_000);
}

/** A typed discount in Kč, in haléře, from 0 to the line limit; an empty text is 0, anything else null. */
export function parseDiscountAmount(text: string): number | null {
  return parseWithin(text, LIMITS.lineCents);
}

/** Basis points as the user types them: 1250 → "12,5". */
export function percentToInput(basisPoints: number): string {
  return centsToInput(basisPoints).replace(/(,\d)0$/, '$1');
}

/** "12,5 %" or "50,50 Kč", with no-break spaces. */
export function formatDiscount(discount: Discount): string {
  return discount.kind === 'percent' ? `${percentToInput(discount.basisPoints)}${NBSP}%` : formatCzk(discount.cents);
}
