import { isValidIco } from '../czech/ico';
import { customerKey } from './customerKey';
import type { Party } from './invoice';
import { LIMITS } from './limits';
import { nameKey } from './nameKey';
import { hasUncheckedIco } from './uncheckedIco';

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
  /** Which customer each incoming one is taken for, in their order. */
  keys: string[];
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
 * An incoming customer whose IČO fails its check is the customer of its name with a valid IČO, when the saved and the
 * incoming ones give that name exactly one: the number was most likely mistyped. A blank IČO is left a customer of its
 * own.
 */
function incomingKeys(saved: readonly Party[], incoming: readonly Party[]): string[] {
  const owners = new Map<string, string | null>();
  for (const party of [...saved, ...incoming]) {
    if (!isValidIco(party.ico)) continue;
    const name = nameKey(party.name);
    const key = customerKey(party);
    const owner = owners.get(name);
    owners.set(name, owner === undefined || owner === key ? key : null);
  }
  return incoming.map(
    (party) => (hasUncheckedIco(party) ? owners.get(nameKey(party.name)) : null) ?? customerKey(party),
  );
}

function merge(saved: readonly Party[], incoming: readonly Party[], keys: string[]): PartyMerge {
  // The row with the valid IČO stands for the customer, wherever it is among the rows.
  const leads = new Map<string, number>();
  incoming.forEach((party, index) => {
    const key = keys[index] ?? '';
    const lead = incoming[leads.get(key) ?? -1];
    if (!lead || (customerKey(lead) !== key && customerKey(party) === key)) leads.set(key, index);
  });
  const waiting = new Map<string, Party>();
  const repeated: Party[] = [];
  incoming.forEach((party, index) => {
    const key = keys[index] ?? '';
    if (leads.get(key) === index) waiting.set(key, party);
    else repeated.push(party);
  });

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
  return { customers: [...kept, ...added], added, completed, unchanged, repeated, leftOut: fresh.slice(room), keys };
}

/**
 * The saved customers with the incoming ones, of which the first of each customer counts, before it the one with the
 * valid IČO. A saved customer stays as it is, only a wholly blank address and a blank DIČ are filled in.
 */
export function mergeParties(saved: readonly Party[], incoming: readonly Party[]): PartyMerge {
  return merge(saved, incoming, incomingKeys(saved, incoming));
}

/**
 * The customers once the `added` and `completed` of a merge are stored, next to saved ones that may have changed since.
 * Nobody is taken for a namesake again: the rows that told two namesakes apart are not among the decided ones.
 */
export function storeMerged(saved: readonly Party[], decided: readonly Party[]): Party[] {
  return merge(saved, decided, decided.map(customerKey)).customers;
}
