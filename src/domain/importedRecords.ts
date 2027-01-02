import type { Invoice, Party } from './invoice';
import { invoiceSlug } from './invoiceNumber';
import { compareInvoiceAge, compareInvoiceNumbers } from './invoiceSort';
import { LIMITS } from './limits';
import { mergeParties } from './partyMerge';
import type { InvoiceRecords } from './records';

/** An invoice of another program, before it is stored: storing gives it its id. Credit notes are not imported. */
export type ImportedInvoice = Omit<Invoice, 'id' | 'savedAt' | 'creditOf'>;

export interface MergedCustomers {
  customers: Party[];
  added: number;
  /** New customers there was no room for. */
  leftOut: number;
}

/**
 * The saved customers with those of the imported invoices, each as its newest invoice names it, merged as
 * `mergeParties` does.
 */
export function mergeCustomers(saved: Party[], invoices: readonly ImportedInvoice[]): MergedCustomers {
  const newestFirst = [...invoices].sort((a, b) => compareInvoiceAge(b, a));
  const merged = mergeParties(
    saved,
    newestFirst.map(({ customer }) => customer),
  );
  return { customers: merged.customers, added: merged.added.length, leftOut: merged.leftOut.length };
}

/** The Czech reason these invoices do not fit next to the stored ones, else null. */
export function importLimitProblem(storedCount: number, importedCount: number): string | null {
  if (storedCount + importedCount <= LIMITS.invoices) return null;
  return 'Tolik faktur se do Invoo nevejde, pojme jich nejvýš 10 000. Vyber menší soubor, třeba jen za poslední roky.';
}

/**
 * Adds all the invoices, or throws the Czech reason and adds none. Stored invoices, the profile and saved items are
 * never changed.
 */
export function importInvoices<T extends InvoiceRecords>(
  data: T,
  invoices: readonly ImportedInvoice[],
  now: string,
): T {
  const problem = importLimitProblem(data.invoices.length, invoices.length);
  if (problem) throw new Error(problem);
  const numbers = new Set(data.invoices.map((invoice) => invoice.number.trim()));
  const ids = new Set(data.invoices.map((invoice) => invoice.id));
  // Remembered per slug: many numbers with one slug would otherwise search from the start each time.
  const lastSuffix = new Map<string, number>();
  const freeId = (number: string): string => {
    const slug = invoiceSlug(number);
    let suffix = lastSuffix.get(slug) ?? 1;
    let id = suffix === 1 ? slug : `${slug}-${suffix}`;
    while (ids.has(id)) {
      suffix += 1;
      id = `${slug}-${suffix}`;
    }
    lastSuffix.set(slug, suffix);
    ids.add(id);
    return id;
  };
  const added = invoices.map((invoice): Invoice => {
    const number = invoice.number.trim();
    if (numbers.has(number)) {
      throw new Error(
        `Faktura s číslem ${number} už v Invoo je. Nic se nepřidalo, zkontroluj náhled a potvrď ho znovu.`,
      );
    }
    numbers.add(number);
    return { ...structuredClone(invoice), id: freeId(number), number, savedAt: now };
  });
  return {
    ...data,
    invoices: [...data.invoices, ...added].sort((a, b) => compareInvoiceNumbers(b.number, a.number)),
    customers: mergeCustomers(data.customers, invoices).customers,
  };
}
