import type { LinkState } from '../storage/linkedFileState';
import { parseHash, toHash } from './router';

export interface PageNow {
  hash: string;
  visible: boolean;
  printing: boolean;
  /** A form with changes is open somewhere in this tab. */
  held: boolean;
  /** The user is in a field: what stands there may be kept nowhere. */
  typing: boolean;
  link: LinkState['kind'];
  /** The browser storage holds the data. */
  stored: boolean;
}

/**
 * Whether the page may leave for Google and be opened anew without the user noticing: nothing typed, asked, printed
 * or under way may be lost by it.
 */
export function mayLeavePage({ hash, visible, printing, held, typing, link, stored }: PageNow): boolean {
  const route = parseHash(hash)?.name;
  const inForm = held || typing || route === 'nova' || route === 'upravit';
  return visible && stored && !printing && !inForm && link !== 'conflict' && link !== 'saving';
}

/** Where to come back to after the sign-in: the invoices would load unseen behind the landing page. */
export function pageAfterSignIn(hash: string): string {
  const route = parseHash(hash);
  return route === null || route.name === 'uvod' ? toHash({ name: 'faktury' }) : hash;
}
