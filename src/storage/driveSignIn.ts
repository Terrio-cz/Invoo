import { readStoredRecord, removeStored, writeStoredRecord } from './storedJson';
import { own } from './untrustedJson';

/** `auto`: without a click, and Google must not show anything. */
export type SignInMode = 'click' | 'auto';

/** A sign-in the browser has left for and not come back from. */
export interface PendingSignIn {
  /** Comes back from Google unchanged; a return without it was not asked for here. */
  state: string;
  mode: SignInMode;
  at: number;
  /** The hash of the page left. */
  returnTo: string;
  /** The e-mail of the account the user chose to go on with, though the data is in another one. */
  switchTo: string | null;
}

export type SignInReturn =
  | { kind: 'token'; mode: SignInMode; token: string; expiresAt: number; switchTo: string | null }
  /** The user gave up, Google refused, or the return came too late. */
  | { kind: 'refused'; mode: SignInMode }
  /** Not asked for by this browser. */
  | { kind: 'foreign' };

export interface SignInDeps {
  storage: Storage;
  clientId: string;
  /** The address of the app, exactly as registered at Google. */
  appUrl: string;
  newState: () => string;
  now: () => number;
}

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SIGN_IN_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const KEY = 'invoo.drive.signIn.v1';
const VALID_MS = 10 * 60_000;
const MAX_SECONDS = 3_600;
const RETURN_TO = /^#[A-Za-z0-9-]{1,99}$/;
// What may stand in a header; Google says the length varies.
const TOKEN = /^[\x21-\x7e]{1,4096}$/;

/** 256 random bits. */
export function randomState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function readPendingSignIn(storage: Storage): PendingSignIn | null {
  const stored = readStoredRecord(storage, KEY);
  if (!stored) return null;
  const [state, mode, at, returnTo, switchTo] = ['state', 'mode', 'at', 'returnTo', 'switchTo'].map((key) =>
    own(stored, key),
  );
  if (typeof state !== 'string' || state === '' || typeof at !== 'number') return null;
  if (mode !== 'click' && mode !== 'auto') return null;
  return {
    state,
    mode,
    at,
    returnTo: typeof returnTo === 'string' && RETURN_TO.test(returnTo) ? returnTo : '',
    switchTo: typeof switchTo === 'string' ? switchTo : null,
  };
}

export function dropPendingSignIn(storage: Storage): void {
  removeStored(storage, KEY);
}

export interface SignInRequest {
  mode: SignInMode;
  returnTo: string;
  /** The account to sign in to; null lets the user pick one. */
  email: string | null;
  switchTo?: string | null;
}

/**
 * Where to send the browser to sign in; it comes back to the app with the access in the hash (takeReturn).
 * Null when the browser refuses to note the attempt.
 */
export function beginSignIn(
  deps: SignInDeps,
  { mode, returnTo, email, switchTo = null }: SignInRequest,
): string | null {
  const pending: PendingSignIn = { state: deps.newState(), mode, at: deps.now(), returnTo, switchTo };
  if (!writeStoredRecord(deps.storage, KEY, pending)) return null;
  const query = new URLSearchParams({
    client_id: deps.clientId,
    redirect_uri: deps.appUrl,
    response_type: 'token',
    scope: DRIVE_SCOPE,
    state: pending.state,
  });
  // No consent is asked for: Google shows it by itself when the access is missing or was taken back.
  if (mode === 'auto') query.set('prompt', 'none');
  else if (email === null) query.set('prompt', 'select_account');
  if (email !== null) query.set('login_hint', email);
  return `${SIGN_IN_URL}?${query}`;
}

function readReturn(hash: URLSearchParams, { mode, at, switchTo }: PendingSignIn, now: number): SignInReturn {
  const token = hash.get('access_token') ?? '';
  const seconds = Number(hash.get('expires_in'));
  // Google leaves the scope out only when it is the one asked for.
  const granted = (hash.get('scope') ?? DRIVE_SCOPE).split(' ').includes(DRIVE_SCOPE);
  const inTime = now - at < VALID_MS;
  if (hash.has('error') || !TOKEN.test(token) || !(seconds > 0) || !granted || !inTime)
    return { kind: 'refused', mode };
  return { kind: 'token', mode, token, expiresAt: now + Math.min(seconds, MAX_SECONDS) * 1_000, switchTo };
}

/**
 * Reads what Google sent the browser back with, and puts the page left in its place, so that the access stays neither
 * in the address nor in the history. Null for any other address. A return this browser did not ask for is ignored:
 * a link made by somebody else would connect their Drive.
 */
export function takeReturn(
  page: { location: Pick<Location, 'hash' | 'pathname' | 'search'>; history: Pick<History, 'replaceState'> },
  storage: Storage,
  now: number,
): SignInReturn | null {
  const { hash: text, pathname, search } = page.location;
  const hash = new URLSearchParams(text.replace(/^#/, ''));
  if (!hash.has('state') || !(hash.has('access_token') || hash.has('error'))) return null;
  const pending = readPendingSignIn(storage);
  const expected = pending !== null && pending.state === hash.get('state') ? pending : null;
  page.history.replaceState(null, '', `${pathname}${search}${expected?.returnTo ?? ''}`);
  if (!expected) return { kind: 'foreign' };
  dropPendingSignIn(storage);
  return readReturn(hash, expected, now);
}
