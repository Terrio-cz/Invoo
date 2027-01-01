import type { Party } from './invoice';
import { nameKey } from './nameKey';

/** The saved customers of this name; none for an empty one. */
export function customersNamed(customers: readonly Party[], name: string): Party[] {
  const key = nameKey(name);
  return key === '' ? [] : customers.filter((customer) => nameKey(customer.name) === key);
}
