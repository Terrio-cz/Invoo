import type { Invoice } from '../domain/invoice';

/** An unsaved invoice with no customer, item, note or discount: its number and dates were filled in by Invoo. */
export function isBlankDraft({ customer, items, note, discount }: Invoice): boolean {
  const empty = (text: string) => text.trim() === '';
  return (
    Object.values(customer).every(empty) &&
    items.every((item) => empty(item.description) && item.unitPriceCents === 0 && !item.discount) &&
    empty(note) &&
    !discount
  );
}
