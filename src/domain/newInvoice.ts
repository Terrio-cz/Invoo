import { addDays, diffDays } from './dates';
import { isImportedInvoice, isImportedRounding } from './importedItems';
import { emptyParty, type Invoice, type InvoiceItem } from './invoice';
import { defaultAppearance } from './invoiceAppearance';
import { nextNumber, uniqueInvoiceId, variableSymbolFor } from './invoiceNumber';
import { isBankTransfer } from './paymentMethod';
import { isUncheckedZero } from './uncheckedZero';
import { savedProfile, snapshotOf, type SupplierProfile } from './supplierProfile';
import { defaultVatRate, raiseZeroRates } from './vatTreatment';

const DUE_DAYS = 14;

export interface InvoiceBook {
  invoices: Invoice[];
  supplier: SupplierProfile | null;
}

export function newItem(vatPayer: boolean, newId: () => string): InvoiceItem {
  return {
    id: newId(),
    description: '',
    quantity: '1',
    unit: 'ks',
    unitPriceCents: 0,
    vatRate: defaultVatRate(vatPayer),
  };
}

/** A fresh invoice continuing the number series, with the current supplier profile and its look. */
export function createBlankInvoice(book: InvoiceBook, today: string, newId: () => string): Invoice {
  const number = nextNumber(book.invoices, today);
  const profile = savedProfile(book);
  const supplier = snapshotOf(profile);
  return {
    id: uniqueInvoiceId(number, new Set(book.invoices.map((i) => i.id))),
    number,
    issueDate: today,
    dueDate: addDays(today, DUE_DAYS),
    taxableSupplyDate: today,
    variableSymbol: variableSymbolFor(number),
    supplier,
    appearance: { ...(profile?.appearance ?? defaultAppearance()) },
    customer: emptyParty(),
    items: [newItem(supplier.vatPayer, newId)],
    note: '',
    paymentMethod: 'Převodem',
    showQr: true,
    paid: false,
    paidAt: null,
    sentAt: null,
    remindedAt: null,
    savedAt: '',
  };
}

/**
 * A copy dated today with a new number, the same payment term and template, and the current supplier profile with
 * its accent, logo and footer; unpaid, not sent and not reminded. What an import derived from that one document, its
 * rounding and the QR payment switched off for a transfer, is not copied.
 */
export function duplicateInvoice(source: Invoice, book: InvoiceBook, today: string, newId: () => string): Invoice {
  const blank = createBlankInvoice(book, today, newId);
  const term = Math.max(0, diffDays(source.issueDate, source.dueDate) || 0);
  const supplier = book.supplier ? blank.supplier : structuredClone(source.supplier);
  // A copied line is a new line: the migrated rounding of the source does not carry over. A payer's copy of a
  // payer's migrated 0 % keeps the id, so the rate is still asked about.
  const bothPayers = source.supplier.vatPayer && supplier.vatPayer;
  const kept = source.items.filter((item) => !isImportedRounding(item));
  // An invoice needs a line: a rounding that is all there is stays.
  const copied = kept.length > 0 ? kept : source.items;
  // The import switched the QR off for cash or a card too, and the copy says the same method.
  const byTransfer = source.paymentMethod.trim() === '' || isBankTransfer(source.paymentMethod);
  const items: InvoiceItem[] = copied.map((item) => ({
    id: bothPayers && isUncheckedZero(item) ? item.id : newId(),
    description: item.description,
    quantity: item.quantity,
    unit: item.unit,
    unitPriceCents: item.unitPriceCents,
    vatRate: item.vatRate,
    ...(item.discount ? { discount: { ...item.discount } } : {}),
  }));
  return {
    ...blank,
    dueDate: addDays(today, term),
    supplier,
    appearance: { ...blank.appearance, template: source.appearance.template },
    customer: { ...source.customer },
    items: raiseZeroRates(items, source.supplier.vatPayer, supplier.vatPayer),
    ...(source.discount ? { discount: { ...source.discount } } : {}),
    ...(source.pricesWithVat ? { pricesWithVat: true } : {}),
    note: source.note,
    paymentMethod: source.paymentMethod,
    showQr: isImportedInvoice(source) && byTransfer ? blank.showQr : source.showQr,
  };
}

/**
 * The new invoice under the supplier as it is now: the same object while the VAT status holds, else with that supplier
 * and the rates raiseZeroRates gives. The reverse charge and prices with VAT stay in a non-payer's one: saving drops
 * them, and switching back keeps the choice.
 */
export function adoptSupplier(draft: Invoice, supplier: Invoice['supplier']): Invoice {
  if (draft.supplier.vatPayer === supplier.vatPayer) return draft;
  return { ...draft, supplier, items: raiseZeroRates(draft.items, draft.supplier.vatPayer, supplier.vatPayer) };
}

/**
 * A restored new-invoice draft whose number has been used since (saved here or in another tab) gets the next free
 * number, and the matching variable symbol when that was still the automatic one.
 */
export function refreshDraft(draft: Invoice, book: InvoiceBook, today: string): Invoice {
  if (!book.invoices.some((i) => i.number.trim() === draft.number.trim())) return draft;
  const number = nextNumber(book.invoices, today);
  const automaticVs = draft.variableSymbol === variableSymbolFor(draft.number);
  return { ...draft, number, ...(automaticVs ? { variableSymbol: variableSymbolFor(number) } : {}) };
}
