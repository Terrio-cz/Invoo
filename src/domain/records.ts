import type { CatalogItem, Invoice, InvoiceItem, Party } from './invoice';
import { compareInvoiceNumbers } from './invoiceSort';
import { markDateProblem, type InvoiceMark } from './invoiceMark';
import { filledItems } from './invoiceTotals';
import { LIMITS } from './limits';
import { isUncheckedZero } from './migratedRow';
import { withoutReverseCharge } from './vatTreatment';

/** The lists a save touches; the stored data has more fields, which every function here keeps as they are. */
export interface InvoiceRecords {
  invoices: Invoice[];
  /** Most recently used first; capped at LIMITS.customers. */
  customers: Party[];
  /** Most recently used first; capped at LIMITS.catalog. */
  items: CatalogItem[];
}

const norm = (text: string) => text.trim().toLowerCase();

/** Customers are the same when their IČO matches, or their name when neither has an IČO. */
export function sameParty(a: Party, b: Party): boolean {
  if (a.ico.trim() || b.ico.trim()) return a.ico.trim() === b.ico.trim();
  return norm(a.name) === norm(b.name);
}

/** Said when a new invoice got the id of one saved meanwhile under another number; saving again gives it a free id. */
export const ID_TAKEN = 'Mezitím přibyla jiná faktura se stejným označením. Ulož fakturu znovu.';

/**
 * The Czech reason this invoice cannot be stored next to the others (number taken, invoice limit), else null.
 * `create`: the invoice is a new one, so an invoice already holding its id is another invoice, never an older
 * version of this one (two tabs offer the same next number, and with it the same id).
 */
export function saveProblem(data: InvoiceRecords, invoice: Invoice, create = false): string | null {
  const number = invoice.number.trim();
  if (data.invoices.some((i) => (create || i.id !== invoice.id) && i.number.trim() === number)) {
    return `Faktura s číslem ${number} už existuje.`;
  }
  const isNew = !data.invoices.some((i) => i.id === invoice.id);
  if (create && !isNew) return ID_TAKEN;
  if (isNew && data.invoices.length >= LIMITS.invoices) {
    return 'Invoo pojme nejvýš 10 000 faktur. Stáhni si zálohu a starší faktury smaž.';
  }
  return null;
}

// Saved lists keep the most recently used entries: the oldest drop out at the limit, so stored data always loads.
function upsertCustomer(customers: Party[], customer: Party): Party[] {
  if (!customer.name.trim()) return customers;
  const rest = customers.filter((c) => !sameParty(c, customer));
  return [{ ...customer }, ...rest].slice(0, LIMITS.customers);
}

function upsertCatalog(catalog: CatalogItem[], items: InvoiceItem[]): CatalogItem[] {
  const used = items
    .filter((item) => item.description.trim())
    .map((item) => ({
      description: item.description,
      unit: item.unit,
      unitPriceCents: item.unitPriceCents,
      vatRate: item.vatRate,
    }))
    .filter((entry, i, all) => all.findIndex((other) => norm(other.description) === norm(entry.description)) === i);
  const rest = catalog.filter((c) => !used.some((entry) => norm(entry.description) === norm(c.description)));
  return [...used, ...rest].slice(0, LIMITS.catalog);
}

/**
 * Saves the invoice by id (newest number first), without empty rows and, for a non-payer, with the reverse charge
 * turned into 0 % (the total is the same), and remembers its customer and items: with
 * `create` as a new invoice, unpaid, not sent and not reminded; otherwise in place of the one with its id, whose
 * paid, sent and reminded state stays as it was. An edit of an invoice that is no longer among the saved ones
 * (another tab deleted it meanwhile) puts it back with the state the edit holds. Throws the Czech saveProblem when
 * the invoice cannot be stored.
 */
export function saveInvoice<T extends InvoiceRecords>(data: T, invoice: Invoice, now: string, create = false): T {
  const problem = saveProblem(data, invoice, create);
  if (problem) throw new Error(problem);
  const previous = data.invoices.find((i) => i.id === invoice.id);
  const copy = structuredClone(invoice);
  const state = create ? { paid: false, paidAt: null, sentAt: null, remindedAt: null } : (previous ?? copy);
  const items = filledItems(copy.items);
  const saved: Invoice = {
    ...copy,
    number: copy.number.trim(),
    items: copy.supplier.vatPayer ? items : withoutReverseCharge(items),
    savedAt: now,
    paid: state.paid,
    paidAt: state.paidAt,
    sentAt: state.sentAt,
    remindedAt: state.remindedAt,
  };
  const invoices = [...data.invoices.filter((i) => i.id !== invoice.id), saved].sort((a, b) =>
    compareInvoiceNumbers(b.number, a.number),
  );
  return {
    ...data,
    invoices,
    customers: upsertCustomer(data.customers, saved.customer),
    items: upsertCatalog(data.items, saved.items),
  };
}

/**
 * Whose supplier gave a catalog entry its 0 %, judged by the invoice saved last with this description. 'unknown' when
 * there is none, its item is not the one the entry holds (the invoice that wrote it is gone or was changed), or a
 * payer's item still has the 0 % the migration gave it.
 */
export function zeroRateOrigin(entry: CatalogItem, invoices: Invoice[]): 'payer' | 'nonPayer' | 'unknown' {
  const sameDescription = (item: InvoiceItem) => norm(item.description) === norm(entry.description);
  const latest = invoices
    .filter((invoice) => invoice.items.some(sameDescription))
    .reduce<Invoice | undefined>((best, next) => (best && best.savedAt >= next.savedAt ? best : next), undefined);
  const item = latest?.items.find(sameDescription);
  const written =
    item?.unit === entry.unit && item.unitPriceCents === entry.unitPriceCents && item.vatRate === entry.vatRate;
  if (!latest || !written) return 'unknown';
  if (!latest.supplier.vatPayer) return 'nonPayer';
  return isUncheckedZero(item) ? 'unknown' : 'payer';
}

/** Whether a row holds the 0 % of a saved item of the same name whose origin is unknown. */
export function asksAboutSavedZero(items: InvoiceItem[], catalog: CatalogItem[], invoices: Invoice[]): boolean {
  return filledItems(items).some((item) => {
    if (item.vatRate !== 0) return false;
    // Description and rate only: the user may have changed the unit or price after picking the item.
    const entry = catalog.find((c) => c.vatRate === 0 && norm(c.description) === norm(item.description));
    return entry !== undefined && zeroRateOrigin(entry, invoices) === 'unknown';
  });
}

export function deleteInvoice<T extends InvoiceRecords>(data: T, id: string): T {
  return { ...data, invoices: data.invoices.filter((i) => i.id !== id) };
}

/** A date marks the invoice paid on that day; null marks it unpaid. */
export function setPaid<T extends InvoiceRecords>(data: T, id: string, paidAt: string | null): T {
  return {
    ...data,
    invoices: data.invoices.map((i) => (i.id === id ? { ...i, paid: paidAt !== null, paidAt } : i)),
  };
}

/** The day the invoice was sent; null marks it not sent. */
export function setSent<T extends InvoiceRecords>(data: T, id: string, sentAt: string | null): T {
  return { ...data, invoices: data.invoices.map((i) => (i.id === id ? { ...i, sentAt } : i)) };
}

/** The day the customer was reminded; null marks the invoice not reminded. */
export function setReminded<T extends InvoiceRecords>(data: T, id: string, remindedAt: string | null): T {
  return { ...data, invoices: data.invoices.map((i) => (i.id === id ? { ...i, remindedAt } : i)) };
}

/** Said when a date is corrected for a mark the invoice no longer has: another tab removed it meanwhile. */
export const MARK_GONE = 'Označení mezitím zrušila jiná záložka, datum se nezměnilo.';

/**
 * Changes the day of a mark the invoice already has, never adds the mark. A paid invoice without a payment date (older
 * data) is marked. Throws the Czech reason when the day cannot be used or the mark is gone.
 */
export function correctMarkDate<T extends InvoiceRecords>(
  data: T,
  id: string,
  mark: InvoiceMark,
  date: string,
  today: string,
): T {
  const problem = markDateProblem(date, today);
  if (problem) throw new Error(problem);
  const invoice = data.invoices.find((i) => i.id === id);
  const marked = { sent: invoice?.sentAt !== null, reminded: invoice?.remindedAt !== null, paid: invoice?.paid };
  if (!invoice || !marked[mark]) throw new Error(MARK_GONE);
  const field = ({ sent: 'sentAt', reminded: 'remindedAt', paid: 'paidAt' } as const)[mark];
  return { ...data, invoices: data.invoices.map((i) => (i === invoice ? { ...i, [field]: date } : i)) };
}

export function deleteCustomer<T extends InvoiceRecords>(data: T, customer: Party): T {
  return { ...data, customers: data.customers.filter((c) => !sameParty(c, customer)) };
}

export function deleteCatalogItem<T extends InvoiceRecords>(data: T, description: string): T {
  return { ...data, items: data.items.filter((c) => norm(c.description) !== norm(description)) };
}

/** Names in Czech alphabetical order, for lists shown to the user. */
export function byName(a: Party, b: Party): number {
  return a.name.localeCompare(b.name, 'cs');
}

export function byDescription(a: CatalogItem, b: CatalogItem): number {
  return a.description.localeCompare(b.description, 'cs');
}
