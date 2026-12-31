import { compactIco } from '../czech/ico';
import type { Party } from './invoice';

/** What makes two invoices one customer: the IČO, else the name. */
export function customerKey(party: Party): string {
  return compactIco(party.ico) || party.name.trim().toLowerCase();
}
