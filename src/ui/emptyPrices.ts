import { LIMITS } from '../domain/limits';
import { own } from '../storage/untrustedJson';
import { readTab, writeTab } from './tabStorage';

const KEY = 'invoo.emptyPrices';

/**
 * The rows of the new invoice whose price nobody wrote. The invoice stores them as 0, like a written 0, so the
 * difference is kept beside it.
 */
export function readEmptyPrices(): ReadonlySet<string> {
  const record = readTab(KEY);
  const stored = record && own(record, 'rows');
  const ids = Array.isArray(stored) && stored.length <= LIMITS.itemsPerInvoice ? (stored as unknown[]) : [];
  return new Set(ids.filter((id) => typeof id === 'string'));
}

export function writeEmptyPrices(ids: Iterable<string>): void {
  writeTab(KEY, { rows: [...ids] });
}
