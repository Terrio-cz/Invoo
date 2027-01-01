import { customerKey } from './customerKey';
import type { Party } from './invoice';
import { LIMITS } from './limits';

export interface PartyMerge {
  /** The saved customers in their places, the added ones behind them. */
  customers: Party[];
  added: Party[];
  /** Saved customers, as they are after something was filled in. */
  completed: Party[];
  /** Saved customers the incoming ones bring nothing new for. */
  unchanged: Party[];
  /** Incoming customers that came up before. */
  repeated: Party[];
  /** New customers there was no room for. */
  leftOut: Party[];
}

const isBlank = (text: string) => text.trim() === '';

function withMissingDetails(saved: Party, incoming: Party): Party {
  const address = ['street', 'city', 'zip'] as const;
  const wanted: (keyof Party)[] = [
    ...(address.every((field) => isBlank(saved[field])) ? address : []),
    ...(isBlank(saved.dic) ? (['dic'] as const) : []),
  ];
  const filled = wanted.filter((field) => !isBlank(incoming[field]));
  if (filled.length === 0) return saved;
  return { ...saved, ...Object.fromEntries(filled.map((field) => [field, incoming[field]])) };
}

/**
 * The saved customers with the incoming ones, of which the first of each customer counts. A saved customer stays as it
 * is, only a wholly blank address and a blank DIČ are filled in.
 */
export function mergeParties(saved: readonly Party[], incoming: readonly Party[]): PartyMerge {
  const waiting = new Map<string, Party>();
  const repeated: Party[] = [];
  for (const party of incoming) {
    const key = customerKey(party);
    if (waiting.has(key)) repeated.push(party);
    else waiting.set(key, party);
  }

  const completed: Party[] = [];
  const unchanged: Party[] = [];
  const kept = saved.map((customer) => {
    const key = customerKey(customer);
    const match = waiting.get(key);
    if (!match) return customer;
    waiting.delete(key);
    const merged = withMissingDetails(customer, match);
    (merged === customer ? unchanged : completed).push(merged);
    return merged;
  });

  const fresh = [...waiting.values()].map((party) => ({ ...party }));
  const room = Math.max(0, LIMITS.customers - kept.length);
  const added = fresh.slice(0, room);
  return { customers: [...kept, ...added], added, completed, unchanged, repeated, leftOut: fresh.slice(room) };
}
