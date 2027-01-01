import { readStoredRecord, removeStored, writeStoredRecord } from './storedJson';
import { isRecord, own } from './untrustedJson';

export interface DriveAccount {
  /** Stays the same when the user changes the e-mail. */
  id: string;
  /** Null when Google does not say. */
  email: string | null;
}

/** The access Google gave this browser, for about an hour. */
export interface DriveToken {
  token: string;
  expiresAt: number;
  /** Whose it is; null until Google has said so, and until then nothing is read or written with it. */
  account: DriveAccount | null;
}

export const DRIVE_ACCESS_KEY = 'invoo.drive.access.v1';
// A request sent right before the end would be refused on the way.
const EARLY_MS = 2 * 60_000;

function readAccount(value: unknown): DriveAccount | null {
  if (!isRecord(value)) return null;
  const [id, email] = [own(value, 'id'), own(value, 'email')];
  return typeof id === 'string' ? { id, email: typeof email === 'string' ? email : null } : null;
}

/**
 * The access, in localStorage: every tab uses it, and it is known before anything is shown. It never gets into the
 * data, so neither into a backup nor into the file.
 */
export class DriveAccess {
  constructor(
    private readonly storage: Storage,
    private readonly now: () => number,
  ) {}

  /** Null when there is none or it is over; one that is over is removed. */
  read(): DriveToken | null {
    const stored = readStoredRecord(this.storage, DRIVE_ACCESS_KEY);
    if (!stored) return null;
    const [token, expiresAt] = [own(stored, 'token'), own(stored, 'expiresAt')];
    if (typeof token !== 'string' || typeof expiresAt !== 'number' || expiresAt - EARLY_MS <= this.now()) {
      this.clear();
      return null;
    }
    return { token, expiresAt, account: readAccount(own(stored, 'account')) };
  }

  /** The access to that account; null when the user has to sign in to it. */
  tokenFor(accountId: string): string | null {
    const held = this.read();
    return held?.account?.id === accountId ? held.token : null;
  }

  /** False when the browser refused to store it. */
  write(token: DriveToken): boolean {
    return writeStoredRecord(this.storage, DRIVE_ACCESS_KEY, token);
  }

  /** Google no longer takes this one. Another tab may have a newer one by now, which stays. */
  drop(token: string): void {
    if (this.read()?.token === token) this.clear();
  }

  clear(): void {
    removeStored(this.storage, DRIVE_ACCESS_KEY);
  }
}
