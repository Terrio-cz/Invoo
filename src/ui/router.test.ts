import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseHash, preparePages, startRoute, subscribeHash, toHash, type Route } from './router';

describe('parseHash', () => {
  it('reads the known routes and round-trips them', () => {
    const routes: Route[] = [
      { name: 'dobropis', id: 'd2027-001' },
      { name: 'uvod' },
      { name: 'faktury' },
      { name: 'prehledy' },
      { name: 'nova' },
      { name: 'nastaveni' },
      { name: 'upravit', id: '2026-09-001' },
      { name: 'faktura', id: '2026-09-001-2' },
    ];
    for (const route of routes) expect(parseHash(toHash(route))).toEqual(route);
  });

  it('opens the page of summaries at its own address', () => {
    expect(parseHash('#prehledy')).toEqual({ name: 'prehledy' });
  });

  it('treats an empty hash as no route', () => {
    expect(parseHash('')).toBeNull();
    expect(parseHash('#')).toBeNull();
  });

  it('sends a hostile or oversized hash to the landing page', () => {
    expect(parseHash('#faktura-<img src=x onerror=alert(1)>')).toEqual({ name: 'uvod' });
    expect(parseHash('#faktura-')).toEqual({ name: 'uvod' });
    expect(parseHash(`#faktura-${'a'.repeat(200)}`)).toEqual({ name: 'uvod' });
    expect(parseHash('#__proto__')).toEqual({ name: 'uvod' });
  });

  it('keeps an unknown but well-formed id for the not-found page', () => {
    expect(parseHash('#upravit-neexistuje')).toEqual({ name: 'upravit', id: 'neexistuje' });
  });
});

describe('startRoute', () => {
  it('opens the invoices once there is data, else the landing page', () => {
    expect(startRoute({ invoices: [], supplier: null })).toEqual({ name: 'uvod' });
    expect(startRoute({ invoices: [{}], supplier: null })).toEqual({ name: 'faktury' });
    expect(startRoute({ invoices: [], supplier: {} })).toEqual({ name: 'faktury' });
  });
});

describe('subscribeHash', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A window and a document that count the view transitions started. */
  function browser({ reducedMotion = false, transitions = true } = {}) {
    const window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: reducedMotion }) });
    const start = vi.fn((update: () => void) => {
      update();
      return { ready: Promise.reject(new Error('Transition was skipped')) };
    });
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', transitions ? { startViewTransition: start } : {});
    return { start, navigate: () => window.dispatchEvent(new Event('hashchange')) };
  }

  function twoSubscribers() {
    const calls = [vi.fn(), vi.fn()] as const;
    const stop = calls.map((call) => subscribeHash(call));
    return { calls, stop: () => stop.forEach((each) => each()) };
  }

  it('starts one transition per navigation however many subscribe', () => {
    const { start, navigate } = browser();
    const { calls, stop } = twoSubscribers();
    navigate();
    expect(start).toHaveBeenCalledTimes(1);
    for (const call of calls) expect(call).toHaveBeenCalledTimes(1);
    stop();
    navigate();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('takes no typing on the old page while the code of the next one is fetched', async () => {
    const { navigate } = browser({ transitions: false });
    const attributes = new Set<string>();
    const main = {
      setAttribute: (name: string) => attributes.add(name),
      removeAttribute: (name: string) => attributes.delete(name),
    };
    vi.stubGlobal('document', { querySelector: () => main });
    let arrive = () => {};
    preparePages(() => new Promise<void>((resolve) => (arrive = resolve)));
    const stop = subscribeHash(() => {});
    navigate();
    expect([...attributes]).toEqual(['inert']);
    arrive();
    await vi.waitFor(() => expect([...attributes]).toEqual([]));
    stop();
    preparePages(() => null);
  });

  it('gives the focus back when a page still on its way is left for the one shown', () => {
    const { navigate } = browser({ transitions: false });
    const attributes = new Set<string>();
    const link = { focus: vi.fn() };
    const main = {
      setAttribute: (name: string) => attributes.add(name),
      removeAttribute: (name: string) => attributes.delete(name),
      hasAttribute: (name: string) => attributes.has(name),
      contains: (element: unknown) => element === link,
    };
    const document = { querySelector: () => main, activeElement: link as unknown };
    vi.stubGlobal('document', document);
    const location = { hash: '#faktury' };
    Object.assign(window, { location });
    let missing: Promise<void> | null = new Promise<void>(() => {});
    preparePages(() => missing);
    const stop = subscribeHash(() => {});
    location.hash = '#faktura-a';
    navigate();
    // The browser takes the focus from what became inert.
    document.activeElement = null;
    location.hash = '#faktury';
    missing = null;
    navigate();
    expect(link.focus).toHaveBeenCalledTimes(1);
    stop();
    preparePages(() => null);
  });

  it.each([
    ['reduced motion is asked for', { reducedMotion: true }],
    ['the browser has no view transitions', { transitions: false }],
  ])('switches at once when %s', (_, options) => {
    const { start, navigate } = browser(options);
    const { calls, stop } = twoSubscribers();
    navigate();
    expect(start).not.toHaveBeenCalled();
    for (const call of calls) expect(call).toHaveBeenCalledTimes(1);
    stop();
  });
});
