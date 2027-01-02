import { compactIco } from '../czech/ico';
import { customerKey } from './customerKey';
import type { Party } from './invoice';
import { nameKey } from './nameKey';

/**
 * An invalid IČO under several names is a filler ("12345678") that would make one customer of them. Only the saved
 * customer it belongs to keeps it. A DIČ made of the filler goes with it. The names are those of the saved customers,
 * of the incoming ones with an invalid IČO and of `known`, customers seen earlier. A party left alone is returned as is.
 */
export function withoutFillers(
  incoming: readonly Party[],
  saved: readonly Party[],
  isInvalid: (party: Party, index: number) => boolean,
  known: readonly Party[] = [],
): Party[] {
  const savedNames = new Map<string, Set<string>>();
  const allNames = new Map<string, Set<string>>();
  const remember = (names: Map<string, Set<string>>, party: Party) => {
    const key = customerKey(party);
    names.set(key, (names.get(key) ?? new Set()).add(nameKey(party.name)));
  };
  for (const party of saved) {
    remember(savedNames, party);
    remember(allNames, party);
  }
  for (const party of known) remember(allNames, party);
  const invalid = incoming.map(isInvalid);
  incoming.forEach((party, index) => {
    if (invalid[index]) remember(allNames, party);
  });

  return incoming.map((party, index) => {
    const key = customerKey(party);
    const shared = invalid[index] && (allNames.get(key)?.size ?? 0) > 1;
    if (!shared || savedNames.get(key)?.has(nameKey(party.name))) return party;
    const madeOfIco = compactIco(party.dic).replace(/^CZ/i, '') === compactIco(party.ico);
    return { ...party, ico: '', ...(madeOfIco ? { dic: '' } : {}) };
  });
}
