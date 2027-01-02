import { invoiceSlug } from './invoiceNumber';

/** Gives each number an id not in `taken` yet: its slug, else the slug with "-2", "-3"…; the id given is then taken. */
export function freeInvoiceIds(taken: Set<string>): (number: string) => string {
  // Remembered per slug: many numbers with one slug would otherwise search from the start each time.
  const lastSuffix = new Map<string, number>();
  return (number) => {
    const slug = invoiceSlug(number);
    let suffix = lastSuffix.get(slug) ?? 1;
    let id = suffix === 1 ? slug : `${slug}-${suffix}`;
    while (taken.has(id)) {
      suffix += 1;
      id = `${slug}-${suffix}`;
    }
    lastSuffix.set(slug, suffix);
    taken.add(id);
    return id;
  };
}
