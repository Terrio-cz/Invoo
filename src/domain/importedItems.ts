import type { Invoice, InvoiceItem } from './invoice';

/**
 * The row ids an import gives. They stay through every edit and are what an imported invoice is known by later; no row
 * made in Invoo has such an id, and a copy gives its rows new ones.
 */
export const IMPORTED_ITEM_ID = { summary: 'souhrn', rounding: 'zaokrouhleni' } as const;

export const IMPORTED_ROUNDING_TEXT = 'Zaokrouhlení';

/** An import takes a rounding of at most one crown either way. */
const MAX_ROUNDING_CENTS = 100;

export function isImportedInvoice({ items }: Pick<Invoice, 'items'>): boolean {
  return items.some(({ id }) => id === IMPORTED_ITEM_ID.summary || id === IMPORTED_ITEM_ID.rounding);
}

/**
 * Whether the row is still the rounding as the import wrote it. The id alone does not tell: the editor keeps it when
 * the user rewrites the row into an ordinary line.
 */
export function isImportedRounding(item: InvoiceItem): boolean {
  return (
    item.id === IMPORTED_ITEM_ID.rounding &&
    item.description === IMPORTED_ROUNDING_TEXT &&
    item.vatRate === 0 &&
    item.quantity === '1' &&
    Math.abs(item.unitPriceCents) <= MAX_ROUNDING_CENTS &&
    item.discount === undefined
  );
}
