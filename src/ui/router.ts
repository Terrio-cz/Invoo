import { useMemo, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/** Hash routes (#faktury, #nova-faktura…): no server configuration, so any static hosting works. */
export type Route =
  | { name: 'uvod' }
  | { name: 'faktury' }
  | { name: 'prehledy' }
  | { name: 'nova' }
  | { name: 'upravit'; id: string }
  | { name: 'faktura'; id: string }
  | { name: 'dobropis'; id: string }
  | { name: 'nastaveni' };

const MAX_HASH = 100;
const ID = /^[A-Za-z0-9-]{1,64}$/;

/** The route of a hash; null for an empty hash. The id is only ever compared, never rendered as markup. */
export function parseHash(hash: string): Route | null {
  if (hash.length > MAX_HASH) return { name: 'uvod' };
  const value = hash.replace(/^#/, '');
  if (value === '') return null;
  if (value === 'faktury') return { name: 'faktury' };
  if (value === 'prehledy') return { name: 'prehledy' };
  if (value === 'nova-faktura') return { name: 'nova' };
  if (value === 'nastaveni') return { name: 'nastaveni' };
  const match = /^(upravit|faktura|dobropis)-(.+)$/.exec(value);
  if (match && ID.test(match[2] ?? ''))
    return { name: match[1] as 'upravit' | 'faktura' | 'dobropis', id: match[2] ?? '' };
  return { name: 'uvod' };
}

/** Where an empty hash leads: the invoices once there is something to show, otherwise the landing page. */
export function startRoute(data: { invoices: unknown[]; supplier: unknown }): Route {
  return data.invoices.length > 0 || data.supplier !== null ? { name: 'faktury' } : { name: 'uvod' };
}

export function toHash(route: Route): string {
  switch (route.name) {
    case 'uvod':
      return '#uvod';
    case 'faktury':
      return '#faktury';
    case 'prehledy':
      return '#prehledy';
    case 'nova':
      return '#nova-faktura';
    case 'nastaveni':
      return '#nastaveni';
    case 'upravit':
      return `#upravit-${route.id}`;
    case 'faktura':
      return `#faktura-${route.id}`;
    case 'dobropis':
      return `#dobropis-${route.id}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = toHash(route);
}

const listeners = new Set<() => void>();

const tellAll = () => {
  for (const listener of listeners) listener();
};

/** Asked before the page shown is left; `go` goes on to where the user was heading. True holds the user where they are. */
export type LeaveGuard = (go: () => void) => boolean;

let guard: LeaveGuard | null = null;

export function guardLeave(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** The hash the listeners show; the address is ahead of it until the change is let through. */
let shownHash = '';
/** The place of that page in the history of the tab, kept in each entry so that a held step can be taken back. */
let shownAt = 0;
let returning = false;
let passing = false;

function placeOfEntry(): number | undefined {
  const at = (window.history?.state as { at?: unknown } | null | undefined)?.at;
  return typeof at === 'number' ? at : undefined;
}

function arrive(at: number): void {
  shownAt = at;
  window.history?.replaceState({ at }, '');
}

/** How long the old page stays for the code of the next one before that one says it is opening. */
const PAGE_WAIT_MS = 300;

/** The fetch of what a route needs before it can be drawn; null when nothing is missing. */
export type PagePreparation = (route: Route | null) => Promise<unknown> | null;

let prepare: PagePreparation = () => null;
let changes = 0;
/** What had the focus on the page that became inert. */
let focused: HTMLElement | null = null;

export function preparePages(next: PagePreparation): void {
  prepare = next;
}

// One listener for all subscribers: a transition per subscriber would skip the one before it.
function show(hash: string): void {
  const change = ++changes;
  const missing = prepare(parseHash(hash));
  if (!missing) return swap(hash);
  // The old page is about to go: what would be typed into it now would be gone with it.
  const main = document.querySelector?.('main');
  if (main && !main.hasAttribute?.('inert')) focused = document.activeElement as HTMLElement | null;
  main?.setAttribute('inert', '');
  void Promise.race([missing, new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS))]).then(() => {
    // A quicker second change has the page by now.
    if (change === changes) swap(hash);
  });
}

function swap(hash: string): void {
  // Only inside the fade: a render for another reason must still find the old page.
  const reveal = () => {
    const main = document.querySelector?.('main');
    main?.removeAttribute('inert');
    // Left for the page still shown: no new heading takes the focus that inert took away.
    if (hash === shownHash && main?.contains?.(focused)) focused?.focus();
    focused = null;
    shownHash = hash;
    tellAll();
  };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !('startViewTransition' in document)) return reveal();
  // `ready` rejects when the browser skips the fade, for a quicker second click or a hidden tab; the page changes anyway.
  document.startViewTransition(() => flushSync(reveal)).ready.catch(() => undefined);
}

function onHashChange(): void {
  // The step taken back to the page that is still shown.
  if (returning) {
    returning = false;
    return;
  }
  // A link makes a new entry, which has no place yet; Back and Forward reach one that has.
  const at = placeOfEntry() ?? shownAt + 1;
  if (guard && !passing) {
    const steps = at - shownAt;
    const go = () => {
      passing = true;
      window.history.go(steps);
    };
    if (guard(go)) {
      returning = true;
      window.history.go(-steps);
      return;
    }
  }
  passing = false;
  arrive(at);
  show(window.location?.hash ?? '');
}

/** Calls back after every change of the hash that no guard holds, inside one fade of the old page into the new one. */
export function subscribeHash(onChange: () => void): () => void {
  if (listeners.size === 0) {
    shownHash = window.location?.hash ?? '';
    arrive(placeOfEntry() ?? 0);
    window.addEventListener('hashchange', onHashChange);
  }
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) window.removeEventListener('hashchange', onHashChange);
  };
}

export function useHashRoute(): Route | null {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => (listeners.size === 0 ? window.location.hash : shownHash),
    () => '',
  );
  return useMemo(() => parseHash(hash), [hash]);
}
