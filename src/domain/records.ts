import { compactIco } from '../czech/ico';
import { asWritten } from './asWritten';
import { customerKey } from './customerKey';
import { isImportedRounding } from './importedItems';
import { isCreditNote, type CatalogItem, type Invoice, type InvoiceItem, type Party } from './invoice';
import { compareInvoiceNumbers } from './invoiceSort';
import { markDateProblem, type InvoiceMark } from './invoiceMark';
import { filledItems, hasPricesWithVat } from './invoiceTotals';
import { LIMITS } from './limits';
import { nameKey } from './nameKey';
import { standsFor, whoAmong } from './namesakes';
import { isUncheckedZero } from './uncheckedZero';
import { priceWithoutVatCents, priceWithVatCents } from './vatPrice';
import { withoutReverseCharge } from './vatTreatment';

/** The lists a save touches; the stored data has more fields, which every function here keeps as they are. */
export interface InvoiceRecords {
  invoices: Invoice[];
  /** Most recently used first; capped at LIMITS.customers. */
  customers: Party[];
  /** Most recently used first; capped at LIMITS.catalog. */
  items: CatalogItem[];
}

/**
 * Customers are the same when their IČO matches and passes its check, or their name when neither has such an IČO: one
 * that fails the check says nothing about who the customer is.
 */
export function sameParty(a: Party, b: Party): boolean {
  return customerKey(a) === customerKey(b);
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

/**
 * The saved customer an invoice holds with a mistyped IČO, as it is remembered now: under its own name and IČO, with
 * what the invoice says newer. A wholly blank address tells nothing, and a DIČ made of the mistyped IČO is as wrong as
 * that one.
 */
function withNewerDetails(saved: Party, { street, city, zip, ico, dic }: Party): Party {
  const noAddress = [street, city, zip].every((text) => text.trim() === '');
  const noDic = dic.trim() === '' || dic.replace(/\D/g, '') === compactIco(ico);
  return { ...saved, ...(noAddress ? {} : { street, city, zip }), ...(noDic ? {} : { dic }) };
}

// Saved lists keep the most recently used entries: the oldest drop out at the limit, so stored data always loads.
function upsertCustomer(customers: Party[], customer: Party): Party[] {
  if (!customer.name.trim()) return customers;
  const key = whoAmong(customers)(customer);
  const owner = key === customerKey(customer) ? undefined : customers.find((saved) => customerKey(saved) === key);
  const used = owner ? withNewerDetails(owner, customer) : { ...customer };
  // An IČO mistyped, corrected or filled in on the invoice must not leave the customer behind under the wrong or
  // missing one.
  const rest = customers.filter((saved) => customerKey(saved) !== key && !standsFor(used, saved));
  return [used, ...rest].slice(0, LIMITS.customers);
}

// The rounding of an imported invoice belongs to that one total: it is no item to offer again.
function upsertCatalog(catalog: CatalogItem[], invoice: Invoice): CatalogItem[] {
  const withVat = hasPricesWithVat(invoice);
  const used = invoice.items
    .filter((item) => item.description.trim() && !isImportedRounding(item))
    .map(({ description, unit, unitPriceCents, vatRate }): CatalogItem => {
      const saved = catalog.find((entry) => nameKey(entry.description) === nameKey(description));
      // A price only converted for this invoice stays as it was agreed: converting it back can miss it by a haléř.
      if (saved?.unit === unit && saved.vatRate === vatRate && catalogPriceCents(saved, invoice) === unitPriceCents) {
        return { ...saved, description };
      }
      const flag = withVat && vatRate !== 'reverseCharge' ? { pricesWithVat: true as const } : {};
      return { description, unit, unitPriceCents, vatRate, ...flag };
    })
    .filter(
      (entry, i, all) => all.findIndex((other) => nameKey(other.description) === nameKey(entry.description)) === i,
    );
  const rest = catalog.filter((c) => !used.some((entry) => nameKey(entry.description) === nameKey(c.description)));
  return [...used, ...rest].slice(0, LIMITS.catalog);
}

/**
 * The price of a saved item as the invoice states its prices: with VAT added or taken out when the item remembers the
 * other kind. A non-payer's invoice takes the price as it is.
 */
export function catalogPriceCents(entry: CatalogItem, invoice: Pick<Invoice, 'pricesWithVat' | 'supplier'>): number {
  const withVat = hasPricesWithVat(invoice);
  if (!invoice.supplier.vatPayer || withVat === (entry.pricesWithVat === true)) return entry.unitPriceCents;
  const convert = withVat ? priceWithVatCents : priceWithoutVatCents;
  return convert(entry.unitPriceCents, entry.vatRate);
}

/**
 * Saves the invoice by id (newest number first), without empty rows and, for a non-payer, with the reverse charge
 * turned into 0 % and no prices with VAT (the total is the same), and remembers its customer and items: with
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
  if (!saved.supplier.vatPayer) delete saved.pricesWithVat;
  const invoices = [...data.invoices.filter((i) => i.id !== invoice.id), saved].sort((a, b) =>
    compareInvoiceNumbers(b.number, a.number),
  );
  return {
    ...data,
    invoices,
    customers: upsertCustomer(data.customers, saved.customer),
    items: upsertCatalog(data.items, saved),
  };
}

/**
 * Whose supplier gave a catalog entry its 0 %, judged by the invoice saved last with this description. 'unknown' when
 * there is none, its item is not the one the entry holds (the invoice that wrote it is gone or was changed), or a
 * payer's item still has a 0 % nobody confirmed (a migrated invoice or its copy, not saved in the editor since).
 */
export function zeroRateOrigin(entry: CatalogItem, invoices: Invoice[]): 'payer' | 'nonPayer' | 'unknown' {
  const sameDescription = (item: InvoiceItem) => nameKey(item.description) === nameKey(entry.description);
  const latest = invoices
    // A credit note repeats the rows of its invoice, so it says nothing about who set the rate.
    .filter((invoice) => !isCreditNote(invoice) && invoice.items.some(sameDescription))
    .reduce<Invoice | undefined>((best, next) => (best && best.savedAt >= next.savedAt ? best : next), undefined);
  const item = latest?.items.find(sameDescription);
  const written =
    item?.unit === entry.unit && item.unitPriceCents === entry.unitPriceCents && item.vatRate === entry.vatRate;
  if (!latest || !written) return 'unknown';
  if (!latest.supplier.vatPayer) return 'nonPayer';
  return isUncheckedZero(item) ? 'unknown' : 'payer';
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

/**
 * Removes the customer as it is written. Data saved by an older version may hold several customers that are one now
 * (one name, IČO that fail the check), and the bin is for the clicked one. A customer not found as written is removed
 * as the customer it is.
 */
export function deleteCustomer<T extends InvoiceRecords>(data: T, customer: Party): T {
  const written = (c: Party) => asWritten(c) === asWritten(customer);
  const gone = data.customers.some(written) ? written : (c: Party) => sameParty(c, customer);
  return { ...data, customers: data.customers.filter((c) => !gone(c)) };
}

export function deleteCatalogItem<T extends InvoiceRecords>(data: T, description: string): T {
  return { ...data, items: data.items.filter((c) => nameKey(c.description) !== nameKey(description)) };
}

/** Names in Czech alphabetical order, for lists shown to the user. */
export function byName(a: Party, b: Party): number {
  return a.name.localeCompare(b.name, 'cs');
}

export function byDescription(a: CatalogItem, b: CatalogItem): number {
  return a.description.localeCompare(b.description, 'cs');
}
