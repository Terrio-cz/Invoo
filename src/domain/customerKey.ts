import type { Party } from './invoice';

/** What makes two invoices one customer: the IČO, else the name. */
export function customerKey(party: Party): string {
  return party.ico.trim() || party.name.trim().toLowerCase();
}
