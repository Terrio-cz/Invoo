import type { Invoice } from './invoice';

/**
 * The row ids an import gives. They stay through every edit and are what an imported invoice is known by later; no row
 * made in Invoo has such an id, and a copy gives its rows new ones.
 */
export const IMPORTED_ITEM_ID = { summary: 'souhrn', rounding: 'zaokrouhleni' } as const;

export function isImportedInvoice({ items }: Pick<Invoice, 'items'>): boolean {
  return items.some(({ id }) => id === IMPORTED_ITEM_ID.summary || id === IMPORTED_ITEM_ID.rounding);
}
