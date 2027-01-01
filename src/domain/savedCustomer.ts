import type { Party } from './invoice';
import { nameKey } from './nameKey';

/** Everything of a party but its name. */
export const noDetails = { street: '', zip: '', city: '', ico: '', dic: '' };

const DETAILS = Object.keys(noDetails) as (keyof typeof noDetails)[];

export const hasDetails = (party: Party): boolean => DETAILS.some((key) => party[key] !== '');

const sameDetails = (a: Party, b: Party) => DETAILS.every((key) => a[key] === b[key]);

/** The saved customers of this name; none for an empty one. */
export function customersNamed(customers: readonly Party[], name: string): Party[] {
  const key = nameKey(name);
  return key === '' ? [] : customers.filter((customer) => nameKey(customer.name) === key);
}

/** The invoice says about the customer exactly what is saved. */
export function isSavedAs(customer: Party, saved: Party): boolean {
  return nameKey(customer.name) === nameKey(saved.name) && sameDetails(customer, saved);
}

/** The saved customer whose details a customer has under any name: a picked one, whatever was typed over it. */
export function detailsOwner(customer: Party, customers: readonly Party[]): Party | null {
  return hasDetails(customer) ? (customers.find((saved) => sameDetails(saved, customer)) ?? null) : null;
}

/**
 * The saved customer whose details belong to the name just written: the only one of that name, when the details now
 * there are none or another saved customer's. What was typed by hand stays.
 */
export function takenOver(customer: Party, customers: readonly Party[]): Party | null {
  const [saved, second] = customersNamed(customers, customer.name);
  if (!saved || second || sameDetails(customer, saved)) return null;
  return !hasDetails(customer) || detailsOwner(customer, customers) ? saved : null;
}

/** The saved customer whose details stand under a name that no saved customer has. */
export function leftBehind(customer: Party, customers: readonly Party[]): Party | null {
  return customersNamed(customers, customer.name).length > 0 ? null : detailsOwner(customer, customers);
}
