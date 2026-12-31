import { customerKey } from '../domain/customerKey';
import type { AppData } from './appData';

/**
 * A place in the data this browser changed and wrote to the file since the file last gave it data, with everything
 * the place held before. Nobody else is known to have such a change: a changed file that holds one of the earlier
 * contents there was written by a computer that had not seen it, so loading the file would leave the change nowhere.
 */
export interface OwnChange {
  /** The way to the place: the list, what names the entry in it, then its fields. */
  place: string[];
  /** JSON texts; null stands for nothing being there. */
  before: (string | null)[];
}

const textOf = (value: unknown): string | null => (value === undefined ? null : JSON.stringify(value));

/** The entries by what names them. Without a prototype: a name is the user's text, and may be `__proto__`. */
function byKey<T>(list: readonly T[], key: (entry: T) => string): Record<string, T> {
  const entries = Object.create(null) as Record<string, T>;
  for (const entry of list) entries[key(entry)] = entry;
  return entries;
}

/** The data with every list entry under what names it, so that the order of a list makes no difference. */
function tree(data: AppData): unknown {
  const invoices = data.invoices.map((invoice) => ({ ...invoice, items: byKey(invoice.items, (item) => item.id) }));
  return {
    supplier: data.supplier,
    invoices: byKey(invoices, (invoice) => invoice.id),
    customers: byKey(data.customers, customerKey),
    items: byKey(data.items, (item) => item.description.trim().toLowerCase()),
    logos: byKey(data.logos, (logo) => logo.id),
  };
}

function parts(node: unknown): Record<string, unknown> | null {
  return typeof node === 'object' && node !== null && !Array.isArray(node) ? (node as Record<string, unknown>) : null;
}

function at(node: unknown, place: readonly string[]): unknown {
  let value = node;
  for (const key of place) {
    const inner = parts(value);
    if (!inner || !Object.hasOwn(inner, key)) return undefined;
    value = inner[key];
  }
  return value;
}

/**
 * `own` with the places in which `here`, the data this browser is writing to the file, differs from `before`, the
 * data file and browser had in common. Both as the reader builds them.
 */
export function withOwnChanges(own: readonly OwnChange[], before: AppData, here: AppData): OwnChange[] {
  const changes = new Map(own.map((change) => [JSON.stringify(change.place), change]));
  const walk = (was: unknown, is: unknown, place: string[]): void => {
    const [inner, innerNow] = [parts(was), parts(is)];
    if (inner && innerNow) {
      const keys = new Set([...Object.keys(inner), ...Object.keys(innerNow)]);
      for (const key of keys) walk(at(inner, [key]), at(innerNow, [key]), [...place, key]);
      return;
    }
    const held = textOf(was);
    if (held === textOf(is)) return;
    const key = JSON.stringify(place);
    const earlier = changes.get(key)?.before ?? [];
    if (!earlier.includes(held)) changes.set(key, { place, before: [...earlier, held] });
  };
  walk(tree(before), tree(here), []);
  return [...changes.values()];
}

/**
 * The places where `file` holds, instead of a change of this browser, what was there before it, or nothing at all.
 * Another content says nothing either way: the other computer may have changed the place after it got the change
 * made here.
 */
export function undonePlaces(own: readonly OwnChange[], local: AppData, file: AppData): string[][] {
  const [here, there] = [tree(local), tree(file)];
  const undone = own.filter(({ place, before }) => {
    const inFile = textOf(at(there, place));
    return inFile !== textOf(at(here, place)) && (inFile === null || before.includes(inFile));
  });
  return undone.map((change) => change.place);
}
