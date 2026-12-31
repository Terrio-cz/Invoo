import type { Invoice, Party } from './invoice';
import { invoiceSlug } from './invoiceNumber';
import { LIMITS } from './limits';
import type { InvoiceRecords } from './records';

/** An invoice of another program, before it is stored: storing gives it its id. */
export type ImportedInvoice = Omit<Invoice, 'id' | 'savedAt'>;

/** The same key for two parties that sameParty holds for one customer. */
function partyKey(party: Party): string {
  const ico = party.ico.trim();
  return ico ? `ico:${ico}` : `name:${party.name.trim().toLowerCase()}`;
}

export interface MergedCustomers {
  customers: Party[];
  added: number;
  /** New customers there was no room for. */
  leftOut: number;
}

function withMissingDetails(saved: Party, imported: Party): Party {
  const noAddress = [saved.street, saved.city, saved.zip].every((value) => value.trim() === '');
  const { street, city, zip, dic } = imported;
  const completed = {
    ...saved,
    ...(noAddress ? { street, city, zip } : {}),
    ...(saved.dic.trim() === '' ? { dic } : {}),
  };
  const same = (Object.keys(completed) as (keyof Party)[]).every((field) => completed[field] === saved[field]);
  return same ? saved : completed;
}

/**
 * The saved customers with those of the imported invoices, each as its newest invoice names it. A saved customer stays
 * as it is, only a wholly blank address and a blank DIČ are filled in; new ones go behind the saved ones.
 */
export function mergeCustomers(saved: Party[], invoices: readonly ImportedInvoice[]): MergedCustomers {
  const newestFirst = [...invoices].sort((a, b) =>
    a.issueDate < b.issueDate ? 1 : a.issueDate > b.issueDate ? -1 : 0,
  );
  const imported = new Map<string, Party>();
  for (const { customer } of newestFirst) {
    const key = partyKey(customer);
    if (!imported.has(key)) imported.set(key, customer);
  }
  const customers = saved.map((customer) => {
    const key = partyKey(customer);
    const match = imported.get(key);
    if (!match) return customer;
    imported.delete(key);
    return withMissingDetails(customer, match);
  });
  const added = [...imported.values()].slice(0, Math.max(0, LIMITS.customers - customers.length));
  return {
    customers: [...customers, ...added.map((customer) => ({ ...customer }))],
    added: added.length,
    leftOut: imported.size - added.length,
  };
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
    invoices: [...data.invoices, ...added].sort((a, b) => b.number.localeCompare(a.number)),
    customers: mergeCustomers(data.customers, invoices).customers,
  };
}
