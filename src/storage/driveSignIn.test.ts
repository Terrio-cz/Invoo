import { describe, expect, it } from 'vitest';
import { beginSignIn, DRIVE_SCOPE, takeReturn, type SignInMode } from './driveSignIn';
import { MemoryStorage } from './memoryStorage';

const NOW = Date.parse('2026-09-02T08:00:00.000Z');
const MINUTE = 60_000;
const APP = 'https://app.example.test/Invoo/';

function begun({
  mode = 'click',
  email = null,
  returnTo = '#faktury',
}: { mode?: SignInMode; email?: string | null; returnTo?: string } = {}) {
  const storage = new MemoryStorage();
  const deps = { storage, clientId: 'client', appUrl: APP, newState: () => 'state-1', now: () => NOW };
  const url = new URL(beginSignIn(deps, { mode, returnTo, email }) ?? '');
  return { storage, query: Object.fromEntries(url.searchParams) };
}

/** Opens the app at the hash; the result is what it made of it, and the address left. */
function opened(storage: MemoryStorage, hash: string, now = NOW + MINUTE) {
  let address = `/Invoo/${hash}`;
  const page = {
    location: { hash, pathname: '/Invoo/', search: '' },
    history: {
      replaceState: (_data: unknown, _title: string, url?: string | URL | null) => void (address = String(url)),
    },
  };
  return { returned: takeReturn(page, storage, now), address };
}

const answer = (change: Record<string, string> = {}) =>
  `#${new URLSearchParams({ state: 'state-1', access_token: 'secret', expires_in: '3599', scope: DRIVE_SCOPE, ...change })}`;

describe('beginSignIn', () => {
  it('asks for the files of Invoo only, and to come back to the app', () => {
    expect(begun().query).toEqual({
      client_id: 'client',
      redirect_uri: APP,
      response_type: 'token',
      scope: 'https://www.googleapis.com/auth/drive.file',
      state: 'state-1',
      prompt: 'select_account',
    });
  });

  it('for a repeated click names the account connected before and leaves the questions to Google', () => {
    const { query } = begun({ mode: 'click', email: 'jana@example.test' });
    expect(query).toMatchObject({ login_hint: 'jana@example.test' });
    expect(query).not.toHaveProperty('prompt');
  });

  it('for an automatic renewal names the account connected before and lets Google ask nothing', () => {
    expect(begun({ mode: 'auto', email: 'jana@example.test' }).query).toMatchObject({
      prompt: 'none',
      login_hint: 'jana@example.test',
    });
  });

  it('does not leave when the browser refuses to note the attempt', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const deps = { storage, clientId: 'client', appUrl: APP, newState: () => 'state-1', now: () => NOW };
    expect(beginSignIn(deps, { mode: 'click', returnTo: '', email: null })).toBeNull();
  });
});

describe('takeReturn', () => {
  it('reads the access and puts the page left back into the address', () => {
    expect(opened(begun().storage, answer())).toEqual({
      returned: {
        kind: 'token',
        mode: 'click',
        token: 'secret',
        expiresAt: NOW + MINUTE + 3_599_000,
        switchTo: null,
      },
      address: '/Invoo/#faktury',
    });
  });

  it('ignores an answer with another state, and takes the access out of the address', () => {
    expect(opened(begun().storage, answer({ state: 'state-2' }))).toEqual({
      returned: { kind: 'foreign' },
      address: '/Invoo/',
    });
  });

  it('ignores the same answer opened again', () => {
    const { storage } = begun();
    opened(storage, answer());
    expect(opened(storage, answer()).returned).toEqual({ kind: 'foreign' });
  });

  it('still takes the real answer after a foreign one', () => {
    const { storage } = begun();
    opened(storage, answer({ state: 'state-2' }));
    expect(opened(storage, answer()).returned).toMatchObject({ kind: 'token' });
  });

  it.each([
    ['after ten minutes', answer(), 10],
    ['without a session at Google', '#state=state-1&error_subtype=access_denied&error=interaction_required', 1],
    ['without the access to files', answer({ scope: 'https://www.googleapis.com/auth/drive.metadata' }), 1],
    ['with a broken access', answer({ access_token: 'a\r\nb' }), 1],
    ['without its duration', answer({ expires_in: 'x' }), 1],
  ])('refuses an answer %s and keeps the page left', (_case, hash, minutes) => {
    expect(opened(begun().storage, hash, NOW + minutes * MINUTE)).toEqual({
      returned: { kind: 'refused', mode: 'click' },
      address: '/Invoo/#faktury',
    });
  });

  it.each([['#faktury'], ['#faktura-2026-09-001'], [''], ['#state=1']])('leaves the address %j alone', (hash) => {
    expect(opened(begun().storage, hash)).toEqual({ returned: null, address: `/Invoo/${hash}` });
  });

  it('returns only to a page of the app', () => {
    const { storage } = begun({ returnTo: '#x&access_token=1' });
    expect(opened(storage, answer()).address).toBe('/Invoo/');
  });
});
