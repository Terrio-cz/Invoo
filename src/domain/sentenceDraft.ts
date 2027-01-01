import { emptyParty, type Invoice, type Party } from './invoice';
import { customersNamed, hasDetails } from './savedCustomer';

/** What the sentence on the landing page says, before it is an invoice. */
export interface Sentence {
  customer: string;
  description: string;
  /** 0 when no price was written. */
  unitPriceCents: number;
}

export function isEmptySentence({ customer, description, unitPriceCents }: Sentence): boolean {
  return customer.trim() === '' && description.trim() === '' && unitPriceCents === 0;
}

/** Whether a draft holds something of what a sentence would replace: a customer detail, or an item's text or price. */
export function hasSentence(invoice: Invoice): boolean {
  return (
    (Object.values(invoice.customer) as string[]).some((value) => value.trim() !== '') ||
    invoice.items.some((item) => item.description.trim() !== '' || item.unitPriceCents !== 0)
  );
}

/**
 * The draft with the sentence written into it; everything else of the draft stays. The saved customer of the same name
 * brings its details, when only one has any: between two the user picks in the editor. The text and price go to the
 * first item, the one the sentence shows.
 */
export function withSentence(draft: Invoice, sentence: Sentence, customers: readonly Party[]): Invoice {
  const name = sentence.customer.trim();
  const named = customersNamed(customers, name);
  const detailed = named.filter(hasDetails);
  const candidates = detailed.length > 0 ? detailed : named;
  const saved = candidates.length === 1 ? candidates[0] : undefined;
  const [first, ...rest] = draft.items;
  // The sentence says one thing at one price: a quantity or a discount left in the row would change what it says.
  const said = first && {
    ...first,
    quantity: '1',
    description: sentence.description.trim(),
    unitPriceCents: sentence.unitPriceCents,
  };
  delete said?.discount;
  delete said?.legacyLineCents;
  return {
    ...draft,
    customer: name === '' ? draft.customer : saved ? { ...saved } : { ...emptyParty(), name },
    items: said ? [said, ...rest] : draft.items,
  };
}
