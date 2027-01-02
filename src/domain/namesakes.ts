import { compactIco, isValidIco } from '../czech/ico';
import { customerKey } from './customerKey';
import type { Party } from './invoice';
import { nameKey } from './nameKey';

/**
 * An IČO that fails its check says nothing about who the customer is, so of two customers with one name the one whose
 * IČO passes the check stands for the other, which holds the number mistyped or not at all.
 */
export const standsFor = (checked: Party, other: Party): boolean =>
  isValidIco(checked.ico) && !isValidIco(other.ico) && nameKey(checked.name) === nameKey(other.name);

/**
 * Who a party is among the customers: with a mistyped IČO the customer that stands for it, when exactly one does,
 * else itself. A blank IČO is left a customer of its own, since a person and a company may share a name.
 */
export function whoAmong(customers: readonly Party[]): (party: Party) => string {
  const owners = new Map<string, string | null>();
  for (const customer of customers) {
    if (!isValidIco(customer.ico)) continue;
    const name = nameKey(customer.name);
    const key = customerKey(customer);
    const owner = owners.get(name);
    owners.set(name, owner === undefined || owner === key ? key : null);
  }
  return (party) => {
    const mistyped = compactIco(party.ico) !== '' && !isValidIco(party.ico);
    return (mistyped ? owners.get(nameKey(party.name)) : null) ?? customerKey(party);
  };
}
