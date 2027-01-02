import { compactIco, isValidIco } from '../czech/ico';
import type { Party } from './invoice';
import { nameKey } from './nameKey';

/**
 * What makes two invoices one customer: an IČO that passes its check, else the name. An IČO that fails the check stays
 * stored and shown as written, it only says nothing about who the customer is: lists give "12345678" to every company
 * whose number nobody knew.
 */
export function customerKey(party: Party): string {
  const ico = compactIco(party.ico);
  if (isValidIco(ico)) return ico;
  const name = nameKey(party.name);
  // A name that reads as a valid IČO is not the customer with that IČO. No name key holds a capital letter.
  return isValidIco(name) ? `N${name}` : name;
}
