import type { DriveAccess } from './driveAccess';
import { isLost, renewalStep, type RenewalStep } from './driveRenewal';
import { beginSignIn, dropPendingSignIn, readPendingSignIn, type SignInDeps, type SignInReturn } from './driveSignIn';
import { readStoredRecord, removeStored, writeStoredRecord } from './storedJson';
import { own } from './untrustedJson';

/** Removed by disconnecting, in every tab at once. */
export const DRIVE_RENEWAL_KEY = 'invoo.drive.renewal.v1';
const REACH_URL = 'https://accounts.google.com/.well-known/openid-configuration';
const REACH_MS = 2_500;

interface Memory {
  off: boolean;
  triedAt: number | null;
  refusedAt: number | null;
}

const FRESH: Memory = { off: false, triedAt: null, refusedAt: null };

export interface AutomaticSignInDeps extends SignInDeps {
  access: DriveAccess;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  isOnline: () => boolean;
}

/** Whether the page the browser would leave for answers at all: a failed one would take the app away. */
async function isReachable(deps: AutomaticSignInDeps): Promise<boolean> {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), REACH_MS);
  try {
    await deps.fetch(REACH_URL, {
      mode: 'no-cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: request.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    request.abort();
  }
}

/**
 * Renews the access without the user, as driveRenewal.ts allows, and remembers how it went. Without that memory it
 * never does: only a sign-in by the user makes one, and disconnecting removes it, which no browser can refuse.
 */
export class AutomaticSignIn {
  constructor(private readonly deps: AutomaticSignInDeps) {}

  step(safe: boolean): RenewalStep {
    const { storage, now, access, isOnline } = this.deps;
    const pending = readPendingSignIn(storage);
    const at = now();
    if (isLost(pending, at)) {
      // Noted for good, as the next click takes the place of the lost attempt.
      this.switchOff();
      dropPendingSignIn(storage);
    }
    const left = Math.max(0, (access.read()?.expiresAt ?? 0) - at);
    return renewalStep({ now: at, left, online: isOnline(), safe, pending, ...this.memory() });
  }

  /** Where to send the browser now; null when it should stay, also because Google does not answer. */
  async attempt(isSafe: () => boolean, page: { returnTo: string; email: string | null }): Promise<string | null> {
    if (this.step(isSafe()) !== 'redirect' || !(await isReachable(this.deps))) return null;
    // The user may have opened a form meanwhile, and another tab may have left first.
    if (this.step(isSafe()) !== 'redirect') return null;
    // An attempt that cannot be noted could repeat without end.
    if (!this.remember({ triedAt: this.deps.now() })) return null;
    return beginSignIn(this.deps, { mode: 'auto', ...page });
  }

  /** Google sent the browser back. Only a sign-in by the user switches the automatic one on again. */
  returned(back: Exclude<SignInReturn, { kind: 'foreign' }>): void {
    if (back.kind === 'refused' && back.mode === 'auto') this.remember({ refusedAt: this.deps.now() });
    if (back.kind === 'token' && back.mode === 'click') this.switchOn();
  }

  /**
   * The browser did not get to the address of that attempt after all. False when the attempt is over by now: Google
   * answered it in the page opened since, or another one took its place.
   */
  gaveUp(url: string): boolean {
    const pending = readPendingSignIn(this.deps.storage);
    if (pending === null || pending.state !== new URL(url).searchParams.get('state')) return false;
    if (pending.mode === 'auto') this.switchOff();
    dropPendingSignIn(this.deps.storage);
    return true;
  }

  /** The user confirmed the account by hand: from now on the access is renewed without them. */
  switchOn(): void {
    this.remember(FRESH);
  }

  switchOff(): void {
    this.remember({ off: true });
  }

  /** The user disconnected: nothing signs in by itself any more, in this tab or a later one. */
  forget(): void {
    removeStored(this.deps.storage, DRIVE_RENEWAL_KEY);
    dropPendingSignIn(this.deps.storage);
  }

  private memory(): Memory {
    const stored = readStoredRecord(this.deps.storage, DRIVE_RENEWAL_KEY) ?? {};
    const time = (key: string) => {
      const value = own(stored, key);
      return typeof value === 'number' ? value : null;
    };
    return { off: own(stored, 'off') !== false, triedAt: time('triedAt'), refusedAt: time('refusedAt') };
  }

  private remember(change: Partial<Memory>): boolean {
    return writeStoredRecord(this.deps.storage, DRIVE_RENEWAL_KEY, { ...this.memory(), ...change });
  }
}
