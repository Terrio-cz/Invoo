/** Where Invoo ran before: GitHub Pages of the organisation. */
export const OLD_ORIGIN = 'https://terrio-cz.github.io';
export const OLD_ADDRESS = `${OLD_ORIGIN}/Invoo/`;
export const NEW_ORIGIN = 'https://invoo.cz';
export const NEW_ADDRESS = `${NEW_ORIGIN}/`;

/** The page of the new address that takes the invoices over. */
export const RECEIVER_PAGE = 'prenos.html';
/** In links to the old address: a browser may remember its former redirect for an address it has asked for before. */
export const PAST_REDIRECT = 'prenos';

const MAX_SEARCH = 200;
const ROUTE_HASH = /^#[A-Za-z0-9-]{1,99}$/;

/** The hash when it can be a page of the app, else nothing. */
export function routeHash(hash: string): string {
  return ROUTE_HASH.test(hash) ? hash : '';
}

function withoutOwnParameter(search: string): string {
  const query = new URLSearchParams(search.length <= MAX_SEARCH ? search : '');
  query.delete(PAST_REDIRECT);
  return query.toString();
}

/**
 * The same place at the new address. A hash that is no page of the app may be a return from Google with an access
 * token in it, so then neither the hash nor the query goes along.
 */
export function newAddress(page: '' | typeof RECEIVER_PAGE, search: string, hash: string): string {
  const url = new URL(page, NEW_ADDRESS);
  const route = routeHash(hash);
  if (route === '' && hash !== '' && hash !== '#') return url.href;
  url.search = withoutOwnParameter(search);
  url.hash = route;
  return url.href;
}

/**
 * The page of the old address that hands the invoices over, for the same place in the app. `now` makes it an address
 * the browser has not asked for yet.
 */
export function oldAddress(hash: string, now: number): string {
  return `${OLD_ADDRESS}?${PAST_REDIRECT}=${now}${routeHash(hash)}`;
}

/**
 * The app from the receiving page, at the place the user came for, else at the list. An invoice that got another id on
 * the way is followed to it.
 */
export function appLink(search: string, hash: string, movedIds: ReadonlyMap<string, string> = new Map()): string {
  const query = withoutOwnParameter(search);
  const [, page = '', id = ''] = /^#(faktura-|upravit-)(.+)$/.exec(routeHash(hash)) ?? [];
  const moved = movedIds.get(id);
  const route = moved === undefined ? routeHash(hash) : `#${page}${moved}`;
  return `./${query && `?${query}`}${route || '#faktury'}`;
}
