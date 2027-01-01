import type { SignInMode } from './driveSignIn';

/**
 * What to do about the access to Google Drive: `none`: nothing now, later by itself; `wait`: an attempt is under way,
 * perhaps in another tab; `redirect`: renew it without the user; `button`: only the user can.
 */
export type RenewalStep = 'none' | 'wait' | 'redirect' | 'button';

export interface RenewalInput {
  now: number;
  /** How long the access is still good for, ms; 0 without one. */
  left: number;
  online: boolean;
  /** Leaving the page now takes nothing away from the user. */
  safe: boolean;
  /** The sign-in the browser has not come back from. */
  pending: { mode: SignInMode; at: number } | null;
  /** An automatic attempt did not come back, or came back with another account. */
  off: boolean;
  /** The last automatic attempt. */
  triedAt: number | null;
  /** When Google last refused one. */
  refusedAt: number | null;
}

const RENEW_BELOW_MS = 5 * 60_000;
export const RETURN_MS = 60_000;
const CLICK_MS = 10 * 60_000;
const ATTEMPT_GAP_MS = 10 * 60_000;
const REFUSED_MS = 24 * 60 * 60_000;

/** An automatic attempt that ended on a page of Google's own: the next one would end there too. */
export function isLost(pending: RenewalInput['pending'], now: number): boolean {
  return pending?.mode === 'auto' && !within(pending.at, RETURN_MS, now);
}

/** A time in the future comes from a clock set back since, and says nothing. */
function within(at: number | null, limit: number, now: number): boolean {
  return at !== null && now >= at && now - at < limit;
}

/** The rules of the automatic renewal, for a browser with Google Drive connected. */
export function renewalStep(input: RenewalInput): RenewalStep {
  const { now, left, online, safe, pending, off, triedAt, refusedAt } = input;
  if (left >= RENEW_BELOW_MS || !online) return 'none';
  const byUser = left > 0 ? 'none' : 'button';
  if (pending?.mode === 'auto' && within(pending.at, RETURN_MS, now)) return 'wait';
  // The user is just signing in, perhaps in another tab: an attempt here would spoil that one.
  if (pending?.mode === 'click' && within(pending.at, CLICK_MS, now)) return byUser;
  if (off || isLost(pending, now) || within(refusedAt, REFUSED_MS, now)) return byUser;
  if (within(triedAt, ATTEMPT_GAP_MS, now) || !safe) return 'none';
  return 'redirect';
}
