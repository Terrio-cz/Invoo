import { LIMITS } from '../domain/limits';
import { readTab, writeTab } from './tabStorage';

const KEY = 'invoo-empty-prices';

/**
 * The rows of the new invoice whose price nobody wrote. The invoice stores them as 0, like a written 0, so the
 * difference is kept beside it.
 */
export function readEmptyPrices(): ReadonlySet<string> {
  const stored = readTab(KEY);
  const ids = Array.isArray(stored) && stored.length <= LIMITS.itemsPerInvoice ? (stored as unknown[]) : [];
  return new Set(ids.filter((id) => typeof id === 'string'));
}

export function writeEmptyPrices(ids: Iterable<string>): void {
  writeTab(KEY, [...ids]);
}
